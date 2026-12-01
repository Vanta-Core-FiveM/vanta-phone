# vanta-phone

Phone and tablet for [Vanta Core](https://github.com/Vanta-Core-FiveM/vanta-core). Plain HTML, CSS and JavaScript, no build step.

**Apps:** Phone (real calls with voice), Messages, Contacts, Camera, Gallery, Bank, Garage, Jobs, Weather,
LifeInvader, Bleeter, Weazel News, InstaPic, Notes, Calendar, Calculator, Clock, Browser, Flashlight, Maps,
App Store and Settings. Other resources can add their own apps.

Everything is real data:

- **Phone numbers** are the character's (from vanta-core), shown on the My number card in Contacts and in
  Settings → About. **Share with people nearby** sends your name and number to everyone within 3 metres;
  they choose whether to save it.
- **Texts** are stored, so they arrive even if the other person was offline. **Calls** ring the other phone
  and connect through pma-voice.
- **Bank** shows the real balance and every change to it, and sends money by phone number. With
  [vanta-banking](https://github.com/Vanta-Core-FiveM/vanta-banking) it shows every account you can use and its
  statement, sends to account or phone numbers, pays bills, freezes cards and repays loans.
- **Garage** lists the character's vehicles from `player_vehicles` and can set a GPS waypoint to one that's out.
- **Jobs** shows the job and duty, and lets players take the jobs in `Config.Jobs.SelfService`.
- **Social apps** are shared by the whole city. Weazel News stories can only be published by reporters;
  LifeInvader ads cost money; InstaPic has likes, comments and a verified badge.
- **Camera** takes a real screenshot and uploads it (see below).
- **Weather and the clock** follow the game.
- **Notes, calendar, contacts, settings, PIN and home screen** are saved per character on the server, so
  they follow the character to any PC, and each character has their own phone.

## Requirements

- [vanta-core](https://github.com/Vanta-Core-FiveM/vanta-core) and [oxmysql](https://github.com/overextended/oxmysql)
- An inventory ([vanta-inventory](https://github.com/Vanta-Core-FiveM/vanta-inventory)): the phone needs a
  `phone` item (new characters get one), the tablet a `tablet` item

### Optional

- [pma-voice](https://github.com/AvarianKnight/pma-voice): voice on calls (without it, calls connect silently)
- [screenshot-basic](https://github.com/citizenfx/screenshot-basic) and a [FiveManage](https://fivemanage.com)
  key: the Camera. Add to `server.cfg` (`set`, not `setr`, so players never see it):

  ```cfg
  set FIVEMANAGE_MEDIA_API_KEY "your-key"
  ```

- qb-garages / qb-vehicleshop (anything that fills `player_vehicles`): the Garage app

## Installation

Put this folder in `resources/[vanta]` and make sure it starts after `vanta-core`. The database tables are
created on first start.

The phone opens with **M** (players can rebind it in their settings) and closes with **M** or **Escape**.
The tablet opens by using the item and closes with **Escape**. Drag the bar above either device to move it;
double-click the bar to put it back. Each character's spot is remembered.

Settings are in `config.lua`.

## For other resources

Client:

```lua
exports['vanta-phone']:RegisterApp({
    id = 'mdt',
    label = 'MDT',
    icon = 'https://example.com/icon.png', -- image URL, or a glyph name like 'settings'
    color = 'linear-gradient(135deg, #3d8afe 0%, #0056b3 100%)',
    ui = 'nui://my-mdt/html/index.html',
})
exports['vanta-phone']:UnregisterApp('mdt')
exports['vanta-phone']:OpenPhone()
exports['vanta-phone']:OpenTablet()
exports['vanta-phone']:IsOpen()
exports['vanta-phone']:SendNotification('Title', 'Message', '#3d8afe')
```

Server:

```lua
exports['vanta-phone']:SendText('Dispatch', '5551234567', 'Your car is ready')
exports['vanta-phone']:IsInCall(source)
exports['vanta-phone']:EndCall(source)
```

Staff with the `vanta.phone.verify` ACE can use `/instaverify [id]` and `/instaunverify [id]`. Players with
`vanta.phone.moderate` (or admin) can delete any post.

## Security

The page can only ask the server; the server checks everything. Every request needs a loaded character who
has a phone or tablet and isn't dead or cuffed. Only the person being called can answer, voice channels
are set by the server, transfers check the balance, posts and texts are rate-limited and length-capped,
images must come from allowed hosts (`Config.ImageHosts`), and saved app data has size limits.

## Preview and tests

Open `html/index.html` in a browser: the phone and tablet appear side by side with sample data (`html/js/preview.js`
stands in for the server).

```sh
lua tools/test_server.lua
```

Runs the server code against fake natives and a fake database (98 checks: calls, texts, sharing numbers, bank, phone banking,
jobs, social apps, saved data, devices).
