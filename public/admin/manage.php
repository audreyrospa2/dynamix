<?php
declare(strict_types=1);
define('DYNAMIX_ADMIN', true);
require __DIR__ . '/lib.php';
dx_headers();
try { dx_config(); dx_session(); } catch (Throwable) { header('Location: ./'); exit; }
if (empty($_SESSION['user'])) { header('Location: ./'); exit; }
?><!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Manage content</title><link rel="stylesheet" href="admin.css"></head>
<body><header class="top"><a class="top__link" href="./">← Page text &amp; images</a><span class="top__spacer"></span><span id="tabs"></span></header><div id="msg" role="status"></div><main id="main" class="main" style="padding:1.25rem"><p class="loading">Loading…</p></main><script src="manage.js" defer></script></body></html>
