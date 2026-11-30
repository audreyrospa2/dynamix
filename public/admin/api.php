<?php
// Dynamix Plus admin: JSON API used by admin.js.
declare(strict_types=1);
define('DYNAMIX_ADMIN', true);
require __DIR__ . '/lib.php';
dx_headers();
header('Content-Type: application/json; charset=utf-8');

function dx_out(array $data, int $status = 200)
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    dx_config();
    dx_session();
} catch (Throwable) {
    dx_out(['error' => 'Admin is not set up.'], 503);
}
if (empty($_SESSION['user'])) dx_out(['error' => 'Please sign in again.', 'login' => true], 401);

$action = (string)($_GET['action'] ?? '');
$isPost = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($isPost && (!dx_same_origin() || !dx_csrf_ok($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null))) {
    dx_out(['error' => 'Your session expired. Please reload the page.'], 403);
}
$who = (string)$_SESSION['name'];
$cfg = dx_config();

try {
    switch ($action) {
        case 'state':
            [$groups] = dx_fields();
            $out = ['csrf' => dx_csrf(), 'user' => ['name' => $who, 'email' => $_SESSION['user']], 'repo' => $cfg['github']['owner'] . '/' . $cfg['github']['repo'], 'groups' => $groups, 'overrides' => (object)[], 'deploy' => ['state' => 'unknown']];
            try {
                $out['overrides'] = (object)dx_read_overrides(dx_branch());
                $out['deploy'] = dx_deploy_status();
            } catch (Throwable $t) {
                dx_log('error.log', ['where' => 'state', 'msg' => $t->getMessage()]);
                $out['warning'] = 'Could not reach GitHub. You can look around, but publishing will not work until this is fixed.';
            }
            dx_out($out);

        case 'status':
            $sha = isset($_GET['sha']) && preg_match('/^[a-f0-9]{40}$/', (string)$_GET['sha']) ? (string)$_GET['sha'] : null;
            dx_out(dx_deploy_status($sha));

        case 'upload':
            if (!$isPost) dx_out(['error' => 'POST required'], 405);
            $f = $_FILES['image'] ?? null;
            if (!$f || $f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
                dx_out(['error' => $f && $f['error'] === UPLOAD_ERR_INI_SIZE ? 'That file is too large for the server (limit 10 MB).' : 'The upload failed. Please try again.'], 400);
            }
            if ($f['size'] > 10 * 1024 * 1024) dx_out(['error' => 'Please choose a file under 10 MB.'], 400);
            dx_prune_pending();
            if (count(glob(dx_data_dir('pending') . '/*') ?: []) >= 60) dx_out(['error' => 'Too many unpublished images. Publish your changes first.'], 400);
            try {
                [$bytes, $ext, $w, $h] = dx_process_image($f['tmp_name']);
            } catch (InvalidArgumentException $ex) {
                dx_out(['error' => $ex->getMessage()], 400);
            }
            $name = date('Ymd') . '-' . bin2hex(random_bytes(8)) . '.' . $ext;
            file_put_contents(dx_data_dir('pending') . '/' . $name, $bytes, LOCK_EX);
            dx_out(['path' => '/images/uploads/' . $name, 'w' => $w, 'h' => $h]);

        case 'publish':
            if (!$isPost) dx_out(['error' => 'POST required'], 405);
            $body = json_decode((string)file_get_contents('php://input'), true);
            $changes = is_array($body) ? ($body['changes'] ?? null) : null;
            if (!is_array($changes) || !$changes || count($changes) > 700) dx_out(['error' => 'Nothing to publish.'], 400);
            [, $idx] = dx_fields();
            $clean = [];
            $images = [];
            foreach ($changes as $path => $value) {
                $path = (string)$path;
                if (!preg_match('/^[A-Za-z0-9_.]+$/', $path) || !isset($idx[$path])) dx_out(['error' => 'Unknown field: ' . substr($path, 0, 80)], 400);
                if ($value === null) { $clean[$path] = null; continue; }
                [$ok, $val] = dx_validate_value($path, $idx[$path], $value, $images);
                if (!$ok) dx_out(['error' => $val, 'field' => $path], 422);
                $clean[$path] = $val;
            }
            $sha = dx_publish($clean, $images, $who);
            foreach (array_keys($images) as $name) @unlink(dx_data_dir('pending') . '/' . $name);
            dx_log('audit.log', ['event' => 'publish', 'user' => $_SESSION['user'], 'commit' => $sha, 'fields' => array_keys($clean)]);
            dx_out(['ok' => true, 'sha' => $sha, 'changed' => count($clean)]);

        case 'logout':
            if (!$isPost) dx_out(['error' => 'POST required'], 405);
            dx_log('audit.log', ['event' => 'logout', 'user' => $_SESSION['user']]);
            dx_logout();
            dx_out(['ok' => true]);

        default:
            dx_out(['error' => 'Unknown action'], 404);
    }
} catch (Throwable $t) {
    dx_log('error.log', ['action' => $action, 'msg' => $t->getMessage(), 'at' => basename($t->getFile()) . ':' . $t->getLine()]);
    $msg = match ($t->getMessage()) {
        'fields-missing' => 'The site has not been built yet. Deploy once, then reload.',
        'github-unreachable' => 'Could not reach GitHub. Please try again in a minute.',
        'github-conflict' => 'Someone else published at the same moment. Please try again.',
        default => 'Something went wrong while talking to GitHub. Please try again, or contact your developer.',
    };
    dx_out(['error' => $msg], 502);
}
