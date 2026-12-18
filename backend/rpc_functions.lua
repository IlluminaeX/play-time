local logger     = require("logger")
local millennium = require("millennium")
local fs         = require("fs")
local utils      = require("utils")
local json       = require("json")
local datetime   = require("datetime")

local MAX_BACKUPS = 14

local function is_windows()
    return jit ~= nil and jit.os == "Windows"
end

---@return string
local function data_dir()
    local dir = fs.join(fs.join(millennium.steam_path(), "config"), "playtime-millennium")
    if not fs.exists(dir) then
        fs.create_directories(dir)
    end
    return dir
end

---@param name string
---@return string|nil
local function safe_name(name)
    if type(name) ~= "string" or name == "" or #name > 128 then
        return nil
    end
    if name:find("[^%w_%-%.]") or name:find("%.%.") then
        return nil
    end
    return name
end

---@param dir string
---@param name string
---@return string
local function sub_dir(dir, name)
    local path = fs.join(dir, name)
    if not fs.exists(path) then
        fs.create_directories(path)
    end
    return path
end

--- Keep a rolling set of daily copies of a data file so a bad write can always be recovered.
---@param dir string
---@param name string
local function rotate_backup(dir, name)
    local source = fs.join(dir, name)
    if not fs.is_file(source) then
        return
    end

    local backups = sub_dir(dir, "backups")
    local today = datetime.format(datetime.now(), "%Y-%m-%d")
    local target = fs.join(backups, today .. "_" .. name)
    if fs.exists(target) then
        return
    end
    fs.copy(source, target, false)

    local entries = fs.list(backups)
    if not entries then
        return
    end

    local mine = {}
    for _, entry in ipairs(entries) do
        if entry.is_file and entry.name:sub(-#name) == name then
            table.insert(mine, entry.path)
        end
    end
    table.sort(mine)
    while #mine > MAX_BACKUPS do
        fs.remove(table.remove(mine, 1))
    end
end

--- Absolute path of the folder PlayTime keeps its data in.
---@return string
local function PlayTimeGetDataDir()
    return data_dir()
end

--- Read one of PlayTime's data files, an empty string means it does not exist yet.
---@param name string
---@return string
local function PlayTimeLoad(name)
    local file = safe_name(name)
    if not file then
        return ""
    end
    local path = fs.join(data_dir(), file)
    if not fs.is_file(path) then
        return ""
    end
    local content, err = utils.read_file(path)
    if not content then
        logger:error("Failed to read " .. file .. ": " .. tostring(err))
        return ""
    end
    return content
end

--- Atomically replace one of PlayTime's data files (write to a temp file, then rename).
---@param name string
---@param content string
---@return boolean
local function PlayTimeSave(name, content)
    local file = safe_name(name)
    if not file or type(content) ~= "string" then
        return false
    end

    local dir = data_dir()
    local path = fs.join(dir, file)
    local tmp = path .. ".tmp"

    local ok, err = utils.write_file(tmp, content)
    if not ok then
        logger:error("Failed to write " .. file .. ": " .. tostring(err))
        return false
    end

    pcall(rotate_backup, dir, file)

    local renamed, rename_err = fs.rename(tmp, path, false)
    if not renamed then
        logger:error("Failed to replace " .. file .. ": " .. tostring(rename_err))
        return false
    end
    return true
end

--- Write a user facing export into <data dir>/exports, returns the absolute path ("" on failure).
---@param name string
---@param content string
---@return string
local function PlayTimeExport(name, content)
    local file = safe_name(name)
    if not file or type(content) ~= "string" then
        return ""
    end
    local path = fs.join(sub_dir(data_dir(), "exports"), file)
    local ok, err = utils.write_file(path, content)
    if not ok then
        logger:error("Failed to export " .. file .. ": " .. tostring(err))
        return ""
    end
    return path
end

--- Read a file the user dropped into <data dir>/imports, an empty string means it is missing.
---@param name string
---@return string
local function PlayTimeReadImport(name)
    local file = safe_name(name)
    if not file then
        return ""
    end
    local path = fs.join(sub_dir(data_dir(), "imports"), file)
    if not fs.is_file(path) then
        return ""
    end
    return utils.read_file(path) or ""
end

--- Names of the files waiting in <data dir>/imports, as a JSON array.
---@return string
local function PlayTimeListImports()
    local entries = fs.list(sub_dir(data_dir(), "imports"))
    local names = {}
    for _, entry in ipairs(entries or {}) do
        if entry.is_file and safe_name(entry.name) then
            table.insert(names, '"' .. entry.name .. '"')
        end
    end
    return "[" .. table.concat(names, ",") .. "]"
end

--- SHA-256 of a file (hex), an empty string when it can not be hashed.
---@param path string
---@return string
local function PlayTimeHashFile(path)
    if type(path) ~= "string" then
        return ""
    end
    path = path:gsub('^%s*"(.-)"%s*$', "%1")
    if path == "" or path:find('["\r\n%%]') or not fs.is_file(path) then
        return ""
    end

    if is_windows() then
        local out = utils.exec('certutil -hashfile "' .. path .. '" SHA256')
        local hash = out and out:match("\n%s*([%x ]+)\r?\n")
        return hash and (hash:gsub("%s", "")) or ""
    end

    local out = utils.exec('sha256sum "' .. path .. '"')
    return out and out:match("^(%x+)") or ""
end

--- The sessions of the Non-Steam Playtimes plugin (next to this one), empty when it has none.
---@return string
local function PlayTimeReadNonSteamPlaytimes()
    local plugins = fs.parent_path(fs.parent_path(utils.get_backend_path()))
    local path = fs.join(fs.join(plugins, "non-steam-playtimes"), "sessions.json")
    if not fs.is_file(path) then
        return ""
    end
    return utils.read_file(path) or ""
end

--- Open the data folder in the system file manager.
---@return boolean
local function PlayTimeOpenDataDir()
    local dir = data_dir()
    if is_windows() then
        utils.exec('explorer "' .. dir:gsub("/", "\\") .. '"')
    else
        utils.exec('xdg-open "' .. dir .. '"')
    end
    return true
end

--- Millennium hands every RPC a single string. The frontend sends the call arguments as a JSON
--- array in it and gets `{"value": ...}` (or `{"error": "..."}`) back as a JSON string.
---@param fn function
---@return fun(payload: string): string
local function expose(fn)
    return function(payload)
        local decoded_ok, args = pcall(json.decode, payload or "[]")
        if not decoded_ok or type(args) ~= "table" then
            args = {}
        end

        local ok, result = pcall(fn, (table.unpack or unpack)(args, 1, 3))
        if not ok then
            logger:error("RPC failed: " .. tostring(result))
            return json.encode({ error = tostring(result) })
        end
        return json.encode({ value = result })
    end
end

_G.PlayTimeGetDataDir = expose(PlayTimeGetDataDir)
_G.PlayTimeLoad = expose(PlayTimeLoad)
_G.PlayTimeSave = expose(PlayTimeSave)
_G.PlayTimeExport = expose(PlayTimeExport)
_G.PlayTimeReadImport = expose(PlayTimeReadImport)
_G.PlayTimeListImports = expose(PlayTimeListImports)
_G.PlayTimeHashFile = expose(PlayTimeHashFile)
_G.PlayTimeReadNonSteamPlaytimes = expose(PlayTimeReadNonSteamPlaytimes)
_G.PlayTimeOpenDataDir = expose(PlayTimeOpenDataDir)

logger:info("Registered PlayTime RPC functions")
