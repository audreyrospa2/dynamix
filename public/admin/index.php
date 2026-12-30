<?php
// Dynamix Plus admin: login page and app shell.
declare(strict_types=1);
define('DYNAMIX_ADMIN', true);
require __DIR__ . '/lib.php';
dx_headers();
header('Content-Type: text/html; charset=utf-8');

$e = static fn(string $s): string => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

function dx_page(string $title, string $body, string $class = ''): void
{
    global $e;
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<meta name="robots" content="noindex, nofollow"><title>' . $e($title) . '</title>'
        . '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="admin.css?v=3"></head><body class="' . $e($class) . '">'
        . $body . '</body></html>';
}

try {
    $cfg = dx_config();
} catch (Throwable) {
    http_response_code(503);
    dx_page('Admin not set up', '<main class="login"><div class="card"><h1>Admin not set up yet</h1><p>The configuration file was not found. See <strong>ADMIN-SETUP.md</strong> in the project.</p></div></main>', 'auth');
    exit;
}
dx_session();

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!dx_csrf_ok($_POST['csrf'] ?? null) || !dx_same_origin()) {
        http_response_code(400);
        $error = 'Your session expired. Please try again.';
    } else {
        $email = strtolower(trim((string)($_POST['email'] ?? '')));
        $password = (string)($_POST['password'] ?? '');
        $ip = $_SERVER['REMOTE_ADDR'] ?? '0';
        if (dx_throttled('ip:' . $ip) || dx_throttled('user:' . $email)) {
            http_response_code(429);
            $error = 'Too many attempts. Please wait 15 minutes and try again.';
        } else {
            $users = array_change_key_case($cfg['users'], CASE_LOWER);
            $user = $users[$email] ?? null;
            // Always run one verification so unknown emails take as long as wrong passwords.
            $ok = dx_verify_password($user['hash'] ?? ('pbkdf2$sha256$600000$' . base64_encode(str_repeat("\0", 16)) . '$' . base64_encode(str_repeat("\0", 32))), $password) && $user !== null;
            if ($ok) {
                dx_throttle_clear('ip:' . $ip);
                dx_throttle_clear('user:' . $email);
                session_regenerate_id(true);
                $_SESSION = ['user' => $email, 'name' => (string)($user['name'] ?? $email), 'login_at' => time(), 'last' => time()];
                dx_csrf();
                dx_log('audit.log', ['event' => 'login', 'user' => $email, 'ip' => $ip]);
                header('Location: ./', true, 303);
                exit;
            }
            dx_throttle_fail('ip:' . $ip);
            dx_throttle_fail('user:' . $email);
            dx_log('audit.log', ['event' => 'login-failed', 'user' => $email, 'ip' => $ip]);
            sleep(1);
            http_response_code(401);
            $error = 'Incorrect email or password.';
        }
    }
}

if (empty($_SESSION['user'])) {
    $csrf = dx_csrf();
    dx_page('Sign in | Dynamix Plus admin', '<main class="login"><form class="card" method="post" action="./" autocomplete="on">'
        . '<img class="login__logo" src="/images/logo-dynamix-plus.webp" width="900" height="281" alt="Dynamix Plus">'
        . '<h1>Website admin</h1><p class="muted">Sign in to edit the text and images on the website.</p>'
        . ($error ? '<p class="alert" role="alert">' . $e($error) . '</p>' : '')
        . '<input type="hidden" name="csrf" value="' . $e($csrf) . '">'
        . '<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required autofocus maxlength="200">'
        . '<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="200">'
        . '<button class="btn btn--primary" type="submit">Sign in</button></form></main>', 'auth');
    exit;
}

dx_page('Website admin | Dynamix Plus', '<div id="app" class="app"><p class="loading">Loading…</p></div><noscript><p class="loading">Please enable JavaScript to use the admin.</p></noscript><script src="admin.js?v=3" defer></script>');
