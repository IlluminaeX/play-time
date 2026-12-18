local logger     = require("logger")
local millennium = require("millennium")

-- define the RPC functions
require("rpc_functions")

local function on_load()
    logger:info("PlayTime loaded with Millennium version " .. millennium.version())
    millennium.ready()
end

-- Called when the plugin is disabled or Steam is shutting down.
-- All data is flushed by the frontend as it changes, nothing to clean up here.
local function on_unload()
    logger:info("PlayTime unloaded")
end

return {
    on_load = on_load,
    on_unload = on_unload,
}
