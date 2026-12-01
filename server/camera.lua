-- Camera: the server takes the player's screenshot (screenshot-basic) and uploads it to FiveManage with a
-- key only the server knows. Photos land in the character's Gallery as image URLs.

local uploaded = {} -- [url] = true for photos this server uploaded, so they're allowed in posts

function Phone.IsUploadedPhoto(url)
    return uploaded[url] == true
end

local function apiKey()
    local key = GetConvar(Config.Camera.ApiKeyConvar, '')
    return key ~= '' and key or nil
end

local function cameraReady()
    return GetResourceState('screenshot-basic') == 'started' and apiKey() ~= nil
end

local B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
local DECODE = {}
for i = 1, #B64 do DECODE[B64:byte(i)] = i - 1 end

--- Base64 to bytes, 4 characters at a time (fast enough for a full-size photo).
function Phone.Base64Decode(data)
    data = data:gsub('[^%w%+/]', '')
    local out, n = {}, 0
    for i = 1, #data, 4 do
        local a, b, c, d = DECODE[data:byte(i)], DECODE[data:byte(i + 1) or 0], DECODE[data:byte(i + 2) or 0], DECODE[data:byte(i + 3) or 0]
        if not a or not b then break end
        local v = a * 262144 + b * 4096 + (c or 0) * 64 + (d or 0)
        n += 1
        if d then
            out[n] = string.char(v // 65536, (v // 256) % 256, v % 256)
        elseif c then
            out[n] = string.char(v // 65536, (v // 256) % 256)
        else
            out[n] = string.char(v // 65536)
        end
    end
    return table.concat(out)
end
local base64Decode = Phone.Base64Decode

local function upload(jpeg, cb)
    local boundary = '----vantaphone' .. math.random(100000, 999999)
    local body = table.concat({
        '--', boundary, '\r\n',
        'Content-Disposition: form-data; name="image"; filename="photo.jpg"\r\n',
        'Content-Type: image/jpeg\r\n\r\n',
        jpeg, '\r\n',
        '--', boundary, '--\r\n',
    })
    PerformHttpRequest(Config.Camera.UploadUrl, function(status, response)
        if status < 200 or status >= 300 or not response then return cb(nil) end
        local ok, decoded = pcall(json.decode, response)
        local url = ok and type(decoded) == 'table' and (decoded.url or (decoded.data and decoded.data.url)) or nil
        cb(type(url) == 'string' and url or nil)
    end, 'POST', body, {
        ['Authorization'] = apiKey(),
        ['Content-Type'] = 'multipart/form-data; boundary=' .. boundary,
    })
end

Phone.Callback('cameraStatus', function()
    return { ready = cameraReady() }
end)

-- Returns the photo URL, or { error = ... }. The callback waits for the upload.
Phone.Callback('cameraShoot', function(src)
    if not cameraReady() then return { error = 'setup' } end
    if not Phone.RateLimit(src, 'photo', Config.Camera.Cooldown) then return { error = 'slow' } end
    local p = promise.new()
    exports['screenshot-basic']:requestClientScreenshot(src, { encoding = 'jpg', quality = 0.85 }, function(err, data)
        if err or type(data) ~= 'string' then return p:resolve(nil) end
        local b64 = data:match('^data:image/%w+;base64,(.+)$')
        if not b64 then return p:resolve(nil) end
        upload(base64Decode(b64), function(url) p:resolve(url) end)
    end)
    local url = Citizen.Await(p)
    if not url then return { error = 'upload' } end
    uploaded[url] = true
    return { url = url }
end)
