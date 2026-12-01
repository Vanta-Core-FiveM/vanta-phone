fx_version 'cerulean'
game 'gta5'
lua54 'yes'
name 'vanta-phone'
author 'Vanta Core'
description 'Phone and tablet for Vanta Core: calls, texts, contacts, bank, garage, jobs, social apps, camera and maps'
version '1.0.0'
repository 'https://github.com/Vanta-Core-FiveM/vanta-phone'

shared_script 'config.lua'

client_script 'client/main.lua'

server_scripts {
    '@oxmysql/lib/MySQL.lua',
    'server/main.lua', -- first: the helpers the others use
    'server/messages.lua',
    'server/contacts.lua',
    'server/calls.lua',
    'server/bank.lua',
    'server/garage.lua',
    'server/jobs.lua',
    'server/social.lua',
    'server/camera.lua',
}

ui_page 'html/index.html'

files {
    'html/index.html',
    'html/css/*.css',
    'html/js/*.js',
    'html/data/*.json',
    'html/fonts/*.woff2',
    'html/img/maps/*.jpg',
}

dependencies {
    'vanta-core',
    'oxmysql',
}
