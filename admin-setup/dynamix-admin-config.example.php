<?php
// Copy this file to your cPanel HOME folder (the folder that CONTAINS public_html,
// not a folder inside it) and name it:  dynamix-admin-config.php
// Then set its permissions to 600. Never commit the real file to Git.
return [
  // One entry per person who can log in. Create each hash with:  node admin-setup/make-hash.mjs
  'users' => [
    'client@example.com' => ['name' => 'Client Name', 'hash' => 'PASTE_HASH_HERE'],
    'you@example.com'    => ['name' => 'Audrey',      'hash' => 'PASTE_HASH_HERE'],
  ],

  // The website's GitHub repository and a fine-grained access token (see ADMIN-SETUP.md).
  'github' => [
    'owner'  => 'audreyrospa2',
    'repo'   => 'dynamix',
    'branch' => 'main',
    'token'  => 'github_pat_PASTE_TOKEN_HERE',
  ],
];
