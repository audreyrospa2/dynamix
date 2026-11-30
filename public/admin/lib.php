<?php
// Dynamix Plus admin: shared helpers. Not reachable from the web (see .htaccess).
declare(strict_types=1);
defined('DYNAMIX_ADMIN') or exit;

const DX_OVERRIDES_PATH = 'src/data/overrides.json';
const DX_UPLOAD_DIR_REPO = 'public/images/uploads';
const DX_IMAGE_RE = '#^/images/uploads/(\d{8}-[a-f0-9]{16}\.(?:webp|jpg|png))$#';

/* ------------------------------ config ------------------------------ */

/** Config lives OUTSIDE the web root (e.g. /home/<user>/dynamix-admin-config.php). */
function dx_config(): array
{
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $candidates = [];
    if (($env = getenv('DYNAMIX_ADMIN_CONFIG')) !== false && $env !== '') $candidates[] = $env;
    $docroot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
    if ($docroot !== '') {
        $candidates[] = dirname($docroot) . '/dynamix-admin-config.php';
        $candidates[] = dirname($docroot, 2) . '/dynamix-admin-config.php';
    }
    foreach ($candidates as $file) {
        $real = realpath($file);
        if ($real === false || !is_file($real)) continue;
        // Refuse a config file that sits inside the public web root.
        if ($docroot !== '' && str_starts_with($real, realpath($docroot) . '/')) continue;
        $loaded = require $real;
        if (!is_array($loaded) || empty($loaded['users']) || empty($loaded['github']['token'])) continue;
        $g = $loaded['github'];
        foreach (['owner', 'repo', 'branch'] as $k) {
            if (empty($g[$k]) || !preg_match('#^[A-Za-z0-9._\-/]+$#', (string)$g[$k])) continue 2;
        }
        $loaded['_dir'] = dirname($real);
        return $cfg = $loaded;
    }
    throw new RuntimeException('config-missing');
}

function dx_data_dir(string $sub = ''): string
{
    $dir = dx_config()['_dir'] . '/dynamix-admin-data' . ($sub !== '' ? '/' . $sub : '');
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    return $dir;
}

function dx_log(string $file, array $row): void
{
    $row = ['t' => gmdate('c')] + $row;
    @file_put_contents(dx_data_dir() . '/' . $file, json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);
}

/* ------------------------- headers / session ------------------------- */

function dx_headers(): void
{
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex, nofollow, noarchive');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: same-origin');
    header("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    header_remove('X-Powered-By');
}

function dx_is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function dx_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $path = dx_data_dir('sessions');
    session_save_path($path);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', '43200');
    session_name('dxadmin');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/admin/', 'secure' => dx_is_https(), 'httponly' => true, 'samesite' => 'Strict']);
    session_start();
    if (!empty($_SESSION['user'])) {
        $now = time();
        if ($now - ($_SESSION['last'] ?? 0) > 3600 || $now - ($_SESSION['login_at'] ?? 0) > 43200) {
            dx_logout();
            session_start();
        } else {
            $_SESSION['last'] = $now;
        }
    }
}

function dx_logout(): void
{
    $_SESSION = [];
    if (session_status() === PHP_SESSION_ACTIVE) session_destroy();
}

function dx_csrf(): string
{
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf'];
}

function dx_csrf_ok(?string $token): bool
{
    return is_string($token) && $token !== '' && !empty($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $token);
}

function dx_same_origin(): bool
{
    $host = $_SERVER['HTTP_HOST'] ?? '';
    foreach (['HTTP_ORIGIN', 'HTTP_REFERER'] as $h) {
        if (!empty($_SERVER[$h])) return (string)parse_url($_SERVER[$h], PHP_URL_HOST) . (($p = parse_url($_SERVER[$h], PHP_URL_PORT)) ? ':' . $p : '') === $host;
    }
    return false;
}

/* ----------------------------- passwords ----------------------------- */

function dx_verify_password(string $stored, string $password): bool
{
    if (str_starts_with($stored, 'pbkdf2$')) {
        $p = explode('$', $stored);
        if (count($p) !== 5) return false;
        [, $algo, $iter, $salt, $hash] = $p;
        $salt = base64_decode($salt, true);
        $expected = base64_decode($hash, true);
        if (!in_array($algo, ['sha256', 'sha512'], true) || (int)$iter < 100000 || $salt === false || $expected === false || $expected === '') return false;
        return hash_equals($expected, hash_pbkdf2($algo, $password, $salt, (int)$iter, strlen($expected), true));
    }
    return password_verify($password, $stored);
}

/* --------------------------- login throttling --------------------------- */

function dx_throttle_file(string $key): string
{
    return dx_data_dir('throttle') . '/' . hash('sha256', $key) . '.json';
}

function dx_throttled(string $key): bool
{
    $f = dx_throttle_file($key);
    $fails = is_file($f) ? (json_decode((string)file_get_contents($f), true) ?: []) : [];
    $fails = array_filter($fails, fn($t) => $t > time() - 900);
    return count($fails) >= 5;
}

function dx_throttle_fail(string $key): void
{
    $f = dx_throttle_file($key);
    $fails = is_file($f) ? (json_decode((string)file_get_contents($f), true) ?: []) : [];
    $fails = array_values(array_filter($fails, fn($t) => $t > time() - 900));
    $fails[] = time();
    file_put_contents($f, json_encode($fails), LOCK_EX);
}

function dx_throttle_clear(string $key): void
{
    @unlink(dx_throttle_file($key));
}

/* ------------------------------ fields ------------------------------ */

/** fields.json is generated by the site build. Returns [groups, index path => field|size-field]. */
function dx_fields(): array
{
    static $cache = null;
    if ($cache !== null) return $cache;
    $file = __DIR__ . '/fields.json';
    $data = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
    if (!is_array($data) || !isset($data['groups'])) throw new RuntimeException('fields-missing');
    $idx = [];
    foreach ($data['groups'] as $g) foreach ($g['sections'] as $s) foreach ($s['fields'] as $f) {
        $idx[$f['path']] = $f;
        if (!empty($f['sizeKeys'])) {
            $idx[$f['sizeKeys']['w']] = ['path' => $f['sizeKeys']['w'], 'kind' => 'int', 'parent' => $f['path']];
            $idx[$f['sizeKeys']['h']] = ['path' => $f['sizeKeys']['h'], 'kind' => 'int', 'parent' => $f['path']];
        }
    }
    return $cache = [$data['groups'], $idx];
}

/** Mirrors cleanText() in src/data/overrides.ts. Returns null if the value is unacceptable. */
function dx_clean_text(string $s, bool $html): ?string
{
    if (!mb_check_encoding($s, 'UTF-8')) return null;
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $s);
    $s = preg_replace('/\s*[\r\n]+\s*/', ' ', $s);
    $s = preg_replace('/<(?!\/?strong>)/', '', $s);
    if ($html) {
        $s = preg_replace('/\*\*(.+?)\*\*/s', '<strong>$1</strong>', $s);
        if (substr_count($s, '<strong>') !== substr_count($s, '</strong>')) $s = preg_replace('#</?strong>#', '', $s);
    } else {
        $s = preg_replace('#</?strong>#', '', $s);
    }
    $s = trim($s);
    if ($s === '' || mb_strlen($s) > 3000) return null;
    return $s;
}

function dx_validate_value(string $path, array $field, mixed $value, array &$images): array
{
    // returns [ok(bool), cleanValue|error]
    $key = substr($path, (int)strrpos($path, '.') + 1);
    if ($field['kind'] === 'int') {
        return (is_int($value) && $value >= 1 && $value <= 8000) ? [true, $value] : [false, 'Invalid image size'];
    }
    if (!is_string($value)) return [false, 'Invalid value'];
    if ($field['kind'] === 'image') {
        if (!preg_match(DX_IMAGE_RE, $value, $m)) return [false, 'Invalid image'];
        if (!is_file(dx_data_dir('pending') . '/' . $m[1])) return [false, 'Uploaded image not found, please upload it again'];
        $images[$m[1]] = true;
        return [true, $value];
    }
    $clean = dx_clean_text($value, !empty($field['html']));
    if ($clean === null) return [false, 'This text is empty or too long'];
    $validators = [
        'email' => '/^[^\s@<>"\']+@[^\s@<>"\']+\.[^\s@<>"\']+$/',
        'whatsapp' => '/^\+?[0-9 ()\-]{6,25}$/',
        'phone' => '/^\+?[0-9 ()\-]{6,25}$/',
    ];
    if (isset($validators[$key]) && !preg_match($validators[$key], $clean)) return [false, 'Invalid ' . $key];
    return [true, $clean];
}

/* ------------------------------ GitHub ------------------------------ */

function dx_http(string $method, string $url, ?array $json = null): array
{
    $gh = dx_config()['github'];
    $headers = [
        'Authorization: Bearer ' . $gh['token'],
        'Accept: application/vnd.github+json',
        'X-GitHub-Api-Version: 2022-11-28',
        'User-Agent: dynamix-admin',
    ];
    $body = $json === null ? null : json_encode($json, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($body !== null) $headers[] = 'Content-Type: application/json';

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => 30, CURLOPT_CONNECTTIMEOUT => 10]);
        if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        $out = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['method' => $method, 'header' => implode("\r\n", $headers), 'content' => $body ?? '', 'ignore_errors' => true, 'timeout' => 30]]);
        $out = @file_get_contents($url, false, $ctx);
        $status = 0;
        foreach ($http_response_header ?? [] as $line) if (preg_match('#^HTTP/\S+ (\d{3})#', $line, $m)) $status = (int)$m[1];
    }
    if ($out === false || $status === 0) throw new RuntimeException('github-unreachable');
    return [$status, json_decode((string)$out, true)];
}

function dx_repo_url(): string
{
    $gh = dx_config()['github'];
    return rtrim($gh['api_base'] ?? 'https://api.github.com', '/') . '/repos/' . $gh['owner'] . '/' . $gh['repo'];
}

/** Current overrides.json as stored in the repository (what will be built next). */
function dx_read_overrides(string $ref): array
{
    [$s, $d] = dx_http('GET', dx_repo_url() . '/contents/' . DX_OVERRIDES_PATH . '?ref=' . rawurlencode($ref));
    if ($s === 404) return [];
    if ($s !== 200 || !isset($d['content'])) throw new RuntimeException('github-read');
    $arr = json_decode((string)base64_decode(str_replace("\n", '', $d['content'])), true);
    return is_array($arr) ? $arr : [];
}

function dx_branch(): string
{
    return (string)dx_config()['github']['branch'];
}

function dx_head_sha(): string
{
    [$s, $d] = dx_http('GET', dx_repo_url() . '/git/ref/heads/' . dx_branch());
    if ($s !== 200 || empty($d['object']['sha'])) throw new RuntimeException('github-ref');
    return $d['object']['sha'];
}

/** One atomic commit: overrides.json + any new images. Retries if the branch moved meanwhile. */
function dx_publish(array $changes, array $imageNames, string $who): string
{
    $repo = dx_repo_url();
    $pending = dx_data_dir('pending');
    for ($attempt = 0; $attempt < 3; $attempt++) {
        $head = dx_head_sha();
        [$s, $commit] = dx_http('GET', "$repo/git/commits/$head");
        if ($s !== 200) throw new RuntimeException('github-commit');
        $overrides = dx_read_overrides($head);
        foreach ($changes as $path => $value) {
            if ($value === null) unset($overrides[$path]); else $overrides[$path] = $value;
        }
        ksort($overrides);
        $json = json_encode((object)$overrides, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) . "\n";

        $entries = [];
        [$s, $blob] = dx_http('POST', "$repo/git/blobs", ['content' => $json, 'encoding' => 'utf-8']);
        if ($s !== 201) throw new RuntimeException('github-blob');
        $entries[] = ['path' => DX_OVERRIDES_PATH, 'mode' => '100644', 'type' => 'blob', 'sha' => $blob['sha']];
        foreach (array_keys($imageNames) as $name) {
            [$s, $blob] = dx_http('POST', "$repo/git/blobs", ['content' => base64_encode((string)file_get_contents("$pending/$name")), 'encoding' => 'base64']);
            if ($s !== 201) throw new RuntimeException('github-blob');
            $entries[] = ['path' => DX_UPLOAD_DIR_REPO . '/' . $name, 'mode' => '100644', 'type' => 'blob', 'sha' => $blob['sha']];
        }
        [$s, $tree] = dx_http('POST', "$repo/git/trees", ['base_tree' => $commit['tree']['sha'], 'tree' => $entries]);
        if ($s !== 201) throw new RuntimeException('github-tree');
        $n = count($changes);
        [$s, $new] = dx_http('POST', "$repo/git/commits", [
            'message' => "Content update from admin: $n change" . ($n === 1 ? '' : 's') . " (by $who)",
            'tree' => $tree['sha'], 'parents' => [$head],
        ]);
        if ($s !== 201) throw new RuntimeException('github-newcommit');
        [$s] = dx_http('PATCH', "$repo/git/refs/heads/" . dx_branch(), ['sha' => $new['sha'], 'force' => false]);
        if ($s === 200) return $new['sha'];
        if ($s !== 422 && $s !== 409) throw new RuntimeException('github-update');
        usleep(400000); // branch moved: re-read and try again
    }
    throw new RuntimeException('github-conflict');
}

function dx_deploy_status(?string $sha = null): array
{
    $q = $sha !== null ? 'head_sha=' . rawurlencode($sha) : 'branch=' . rawurlencode(dx_branch());
    [$s, $d] = dx_http('GET', dx_repo_url() . "/actions/runs?$q&per_page=1");
    if ($s !== 200) return ['state' => 'unknown'];
    $run = $d['workflow_runs'][0] ?? null;
    if (!$run) return ['state' => $sha !== null ? 'pending' : 'unknown'];
    $state = match (true) {
        $run['status'] !== 'completed' => 'building',
        $run['conclusion'] === 'success' => 'live',
        default => 'failed',
    };
    return ['state' => $state, 'url' => $run['html_url'] ?? null, 'sha' => $run['head_sha'] ?? null, 'at' => $run['updated_at'] ?? null];
}

/* ------------------------------- images ------------------------------- */

/** Validates and re-encodes an uploaded image (strips metadata, caps size). Returns [bytes, ext, w, h]. */
function dx_process_image(string $tmp): array
{
    $info = @getimagesize($tmp);
    if (!$info) throw new InvalidArgumentException('That file is not an image.');
    [$w, $h, $type] = $info;
    if (!in_array($type, [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) throw new InvalidArgumentException('Please upload a JPG, PNG or WebP image.');
    if ($w < 1 || $h < 1 || $w * $h > 40000000) throw new InvalidArgumentException('That image is too large.');
    $img = match ($type) {
        IMAGETYPE_JPEG => @imagecreatefromjpeg($tmp),
        IMAGETYPE_PNG => @imagecreatefrompng($tmp),
        default => @imagecreatefromwebp($tmp),
    };
    if (!$img) throw new InvalidArgumentException('That image could not be read.');
    if ($type === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
        $o = @exif_read_data($tmp)['Orientation'] ?? 1;
        $deg = [3 => 180, 6 => -90, 8 => 90][$o] ?? 0;
        if ($deg && ($rot = imagerotate($img, $deg, 0))) $img = $rot;
    }
    imagepalettetotruecolor($img);
    imagealphablending($img, false);
    imagesavealpha($img, true);
    $w = imagesx($img);
    if ($w > 2000 && ($scaled = imagescale($img, 2000, -1, IMG_BICUBIC))) {
        $img = $scaled;
        imagealphablending($img, false);
        imagesavealpha($img, true);
    }
    $w = imagesx($img);
    $h = imagesy($img);
    $hasAlpha = $type === IMAGETYPE_PNG || $type === IMAGETYPE_WEBP;
    if (function_exists('imagewebp')) {
        foreach ([82, 72, 62, 50] as $q) {
            ob_start();
            imagewebp($img, null, $q);
            $bytes = (string)ob_get_clean();
            if (strlen($bytes) <= 3000000) break;
        }
        return [$bytes, 'webp', $w, $h];
    }
    ob_start();
    if ($hasAlpha) { imagepng($img, null, 8); $ext = 'png'; } else { imagejpeg($img, null, 85); $ext = 'jpg'; }
    return [(string)ob_get_clean(), $ext, $w, $h];
}

function dx_prune_pending(): void
{
    $dir = dx_data_dir('pending');
    foreach (glob($dir . '/*') ?: [] as $f) if (is_file($f) && filemtime($f) < time() - 7 * 86400) @unlink($f);
}
