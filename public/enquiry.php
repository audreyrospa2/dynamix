<?php
// Stores contact form submissions outside the web root.
declare(strict_types=1);
define('DYNAMIX_ADMIN', true);
require __DIR__ . '/admin/lib.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !dx_same_origin()) { http_response_code(403); exit; }
try { $dir = dx_data_dir('enquiries'); } catch (Throwable) { http_response_code(503); exit; }
$key = 'form:' . ($_SERVER['REMOTE_ADDR'] ?? '0');
if (dx_throttled($key)) { http_response_code(429); exit; }
$row = ['at' => gmdate('Y-m-d H:i') . ' UTC'];
foreach (['name' => 100, 'organisation' => 150, 'email' => 150, 'programme' => 150, 'size' => 60, 'date' => 60, 'budget' => 60, 'message' => 2000] as $k => $max) {
    $v = $_POST[$k] ?? '';
    $row[$k] = is_string($v) ? mb_substr(trim($v), 0, $max) : '';
}
if ($row['name'] === '' || $row['message'] === '' || !filter_var($row['email'], FILTER_VALIDATE_EMAIL)) { http_response_code(422); exit; }
dx_throttle_fail($key); // counts towards 5 per 15 minutes
file_put_contents("$dir/" . gmdate('YmdHis') . '-' . bin2hex(random_bytes(4)) . '.json', json_encode($row, JSON_UNESCAPED_UNICODE), LOCK_EX);
http_response_code(204);
