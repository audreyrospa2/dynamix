<?php
// Blog posts, team members and contact enquiries.
declare(strict_types=1);
define('DYNAMIX_ADMIN', true);
require __DIR__ . '/lib.php';
dx_headers();
header('Content-Type: application/json; charset=utf-8');
const BLOG = 'src/content/blog';
const TEAM = 'src/data/team-members.json';
const SERVICES = 'src/data/service-pages.json';
const BASES = ['wellness', 'corporate', 'facilitation', 'tailored'];

function out(array $d, int $s = 200) { http_response_code($s); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
function gh_json(string $path): ?array {
    [$s, $d] = dx_http('GET', dx_repo_url() . "/contents/$path?ref=" . rawurlencode(dx_branch()));
    if ($s === 404) return null;
    if ($s !== 200) throw new RuntimeException('github-read');
    if (!isset($d['content'])) return $d; // directory listing
    return json_decode((string)base64_decode($d['content']), true);
}
/** One commit. $files: repo path => contents, or null to delete. */
function commit(array $files, string $msg): void {
    $repo = dx_repo_url();
    $call = function (string $m, string $u, ?array $b, int $want) use ($repo) {
        [$s, $d] = dx_http($m, $repo . $u, $b);
        if ($s !== $want) throw new RuntimeException("github $u $s");
        return $d;
    };
    $head = dx_head_sha();
    $base = $call('GET', "/git/commits/$head", null, 200)['tree']['sha'];
    $tree = [];
    foreach ($files as $path => $content) {
        $sha = $content === null ? null : $call('POST', '/git/blobs', ['content' => base64_encode($content), 'encoding' => 'base64'], 201)['sha'];
        $tree[] = ['path' => $path, 'mode' => '100644', 'type' => 'blob', 'sha' => $sha];
    }
    $t = $call('POST', '/git/trees', ['base_tree' => $base, 'tree' => $tree], 201)['sha'];
    $c = $call('POST', '/git/commits', ['message' => $msg, 'tree' => $t, 'parents' => [$head]], 201)['sha'];
    $call('PATCH', '/git/refs/heads/' . dx_branch(), ['sha' => $c, 'force' => false], 200);
}
/** Adds a newly uploaded image to the commit. */
function image(string $p, array &$files): string {
    if (preg_match(DX_IMAGE_RE, $p, $m) && is_file($f = dx_data_dir('pending') . '/' . $m[1])) $files[DX_UPLOAD_DIR_REPO . '/' . $m[1]] = file_get_contents($f);
    if (!preg_match('#^/images/[A-Za-z0-9_\-./]+\.(webp|jpe?g|png)$#', $p) || str_contains($p, '..')) out(['error' => 'Please upload a picture.'], 422);
    return $p;
}
function txt(array $a, string $k, int $max, bool $req = false): string {
    $v = trim((string)($a[$k] ?? ''));
    if (($req && $v === '') || mb_strlen($v) > $max) out(['error' => "Check the field: $k"], 422);
    return $v;
}

/** Rebuilds a page from the template's shape, so links and layout values cannot be changed. */
function merge(mixed $tpl, mixed $in, string $key, array &$files): mixed {
    if (is_array($tpl)) {
        foreach ($tpl as $k => $v) $tpl[$k] = merge($v, is_array($in) ? ($in[$k] ?? null) : null, (string)$k, $files);
        return $tpl;
    }
    if (!is_string($tpl) || !is_string($in) || in_array($key, ['href', 'id', 'tone'], true)) return $tpl;
    if ($key === 'src' || $key === 'figure') return image($in, $files);
    return dx_clean_text($in, true) ?? $tpl;
}

try { dx_config(); dx_session(); } catch (Throwable) { out(['error' => 'Admin is not set up.'], 503); }
if (empty($_SESSION['user'])) out(['error' => 'Please sign in at /admin/ first.'], 401);
$a = (string)($_GET['action'] ?? '');
$post = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($post && (!dx_same_origin() || !dx_csrf_ok($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null))) out(['error' => 'Session expired, reload the page.'], 403);
if (!$post && $a !== 'list') out(['error' => 'POST required'], 405);
$in = json_decode((string)file_get_contents('php://input'), true) ?: [];
$slugOk = fn($s) => is_string($s) && preg_match('/^[a-z0-9]+(-[a-z0-9]+)*$/', $s) && strlen($s) <= 90;
$inbox = dx_data_dir('enquiries');
$who = (string)$_SESSION['name'];

try {
    if ($a === 'list') {
        $posts = [];
        foreach (gh_json(BLOG) ?? [] as $f) if (str_ends_with($f['name'], '.json')) $posts[] = ['slug' => substr($f['name'], 0, -5)] + (gh_json($f['path']) ?? []);
        $mail = [];
        foreach (glob("$inbox/*.json") ?: [] as $f) $mail[] = ['id' => basename($f, '.json')] + (json_decode((string)file_get_contents($f), true) ?: []);
        out(['csrf' => dx_csrf(), 'posts' => $posts, 'team' => gh_json(TEAM) ?? [], 'services' => gh_json(SERVICES), 'bases' => json_decode((string)@file_get_contents(__DIR__ . '/services.json'), true), 'enquiries' => array_reverse($mail)]);
    }
    if ($a === 'save-post') {
        $p = (array)($in['post'] ?? []);
        $slug = $p['slug'] ?? '';
        if (!$slugOk($slug)) out(['error' => 'The web address may only use a-z, 0-9 and hyphens.'], 422);
        if (!empty($in['isNew']) && gh_json(BLOG . "/$slug.json") !== null) out(['error' => 'A post with that web address already exists.'], 409);
        unset($p['slug']);
        $files = [];
        $p['title'] = txt($p, 'title', 200, true);
        $p['excerpt'] = txt($p, 'excerpt', 300, true);
        $p['body'] = txt($p, 'body', 50000, true);
        if (!preg_match('/^\d{4}-\d\d-\d\d/', (string)($p['date'] ?? '')) || !strtotime($p['date'])) out(['error' => 'Date must be YYYY-MM-DD.'], 422);
        $p['cover'] = image((string)($p['cover'] ?? ''), $files);
        if (!empty($p['poster'])) $p['poster'] = image((string)$p['poster'], $files); else unset($p['poster']);
        $p['draft'] = !empty($p['draft']);
        $p['tags'] = array_values(array_filter(array_map('trim', array_map('strval', (array)($p['tags'] ?? [])))));
        if (empty($p['ctaUrl'])) unset($p['ctaUrl']);
        elseif (!preg_match('#^https?://\S+$#', (string)$p['ctaUrl'])) out(['error' => 'The button link must start with https://'], 422);
        if (empty($p['ctaLabel'])) unset($p['ctaLabel']);
        $files[BLOG . "/$slug.json"] = json_encode($p, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) . "\n";
        commit($files, "Blog: save $slug (by $who)");
    } elseif ($a === 'delete-post') {
        if (!$slugOk($in['slug'] ?? '')) out(['error' => 'Unknown post'], 400);
        commit([BLOG . "/{$in['slug']}.json" => null], "Blog: delete {$in['slug']} (by $who)");
    } elseif ($a === 'save-team') {
        $files = []; $team = [];
        foreach ((array)($in['team'] ?? []) as $m) $team[] = ['src' => image((string)($m['src'] ?? ''), $files), 'name' => txt($m, 'name', 100, true), 'role' => txt($m, 'role', 100, true), 'intro' => txt($m, 'intro', 1000, true)];
        $files[TEAM] = json_encode($team, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) . "\n";
        commit($files, "Team update (by $who)");
    } elseif ($a === 'save-pages') {
        $bases = json_decode((string)file_get_contents(__DIR__ . '/services.json'), true);
        $files = []; $copies = []; $seen = ['about', 'workshops', 'contact', 'blog', 'admin', 'our-approach', 'workplace-wellness', 'corporate-training', 'facilitation-training', 'tailored-programmes', 'index', '404', 'images'];
        foreach ((array)($in['services']['copies'] ?? []) as $p) {
            $slug = $p['slug'] ?? ''; $base = $p['base'] ?? '';
            if (!$slugOk($slug) || in_array($slug, $seen, true)) out(['error' => 'Each new page needs its own web address (a-z, 0-9, hyphens).'], 422);
            if (!in_array($base, BASES, true)) out(['error' => 'Unknown page type'], 422);
            $seen[] = $slug;
            $copies[] = ['slug' => $slug, 'base' => $base, 'title' => txt($p, 'title', 60, true), 'hidden' => !empty($p['hidden']), 'data' => merge($bases[$base], $p['data'] ?? null, '', $files)];
        }
        $hidden = array_values(array_intersect(BASES, (array)($in['services']['hidden'] ?? [])));
        $files[SERVICES] = json_encode(['hidden' => $hidden, 'copies' => $copies], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) . "\n";
        commit($files, "Programme pages update (by $who)");
    } elseif ($a === 'delete-enquiry') {
        if (!preg_match('/^[0-9]{14}-[a-f0-9]{8}$/', (string)($in['id'] ?? ''))) out(['error' => 'Unknown enquiry'], 400);
        @unlink("$inbox/{$in['id']}.json");
    } else out(['error' => 'Unknown action'], 404);
    dx_log('audit.log', ['event' => $a, 'user' => $_SESSION['user']]);
    out(['ok' => true]);
} catch (Throwable $t) {
    dx_log('error.log', ['action' => $a, 'msg' => $t->getMessage()]);
    out(['error' => 'Could not save to GitHub. Please try again.'], 502);
}
