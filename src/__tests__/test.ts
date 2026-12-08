import { parseInput } from "../index"

test("parses a URL and a valid trim range", () => {
  expect(parseInput("https://example.com/watch?v=1 1:00 2:30")).toEqual({ url: "https://example.com/watch?v=1", start: "1:00", end: "2:30", section: "*1:00-2:30" })
  expect(parseInput("https://example.com/watch?v=1 1:00 inf").section).toBe("*1:00-inf")
})

test("rejects incomplete and reversed trim ranges", () => {
  expect(() => parseInput("https://example.com/watch?v=1 1:00")).toThrow()
  expect(() => parseInput("https://example.com/watch?v=1 2:30 1:00")).toThrow()
})
import { Context, PublicAPI, Query } from "@wox-launcher/wox-plugin"
import { plugin } from "../index"

test("SDK offers to install a missing tool", async () => {
  const originalPath = process.env.PATH
  process.env.PATH = ""
  const ctx = {} as Context
  const api = {
    GetCacheFolder: jest.fn().mockResolvedValue(process.cwd()),
    RegisterPluginTool: jest.fn().mockResolvedValue({}),
    GetSetting: jest.fn(async (_ctx: Context, key: string) => (["ytdlp_path", "ffmpeg_path"].includes(key) ? process.execPath : ""))
  } as unknown as PublicAPI
  await plugin.init(ctx, { API: api, PluginDirectory: process.cwd() })
  const result = await plugin.query(ctx, { Command: "", Search: "bad-url" } as Query)
  process.env.PATH = originalPath
  if (Array.isArray(result)) throw new Error("Expected QueryResponse")
  expect(result.Results[0].Title).toBe("i18n:missing_ytdlp")
  expect(api.RegisterPluginTool).toHaveBeenCalled()
})

test("marks update command restorable for bindings and restores it", async () => {
  const { promises: fs } = await import("node:fs")
  const os = await import("node:os")
  const path = await import("node:path")
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "wox-vd-restore-"))
  const ytdlpName = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp"
  const ytdlpPath = path.join(dir, ytdlpName)
  await fs.writeFile(ytdlpPath, "")
  const ctx = {} as Context
  const api = {
    GetCacheFolder: jest.fn().mockResolvedValue(dir),
    RegisterPluginTool: jest.fn().mockResolvedValue({}),
    GetSetting: jest.fn().mockResolvedValue("")
  } as unknown as PublicAPI
  try {
    await plugin.init(ctx, { API: api, PluginDirectory: dir })
    const result = await plugin.query(ctx, { Command: "update", Search: "" } as Query)
    if (Array.isArray(result)) throw new Error("Expected QueryResponse")
    expect(result.Results[0].IdentityKey).toBe("videodownloader:command:update")
    expect(result.Results[0].Restore).toEqual({
      ExcludeFromHomepage: true,
      Data: { kind: "command", command: "update" }
    })

    if (!plugin.restoreQueryResult) throw new Error("Expected restoreQueryResult")
    const restored = await plugin.restoreQueryResult(ctx, {
      IdentityKey: "videodownloader:command:update",
      Data: { kind: "command", command: "update" },
      Title: "i18n:update_ytdlp",
      SubTitle: ytdlpPath,
      Icon: result.Results[0].Icon,
      Env: {} as Query["Env"]
    })
    expect(restored?.Title).toBe("i18n:update_ytdlp")
    expect(restored?.SubTitle).toBe(ytdlpPath)
    expect(restored?.Actions).toHaveLength(1)

    await fs.rm(ytdlpPath)
    const originalPath = process.env.PATH
    process.env.PATH = ""
    try {
      const missing = await plugin.restoreQueryResult(ctx, {
        IdentityKey: "videodownloader:command:update",
        Data: { kind: "command", command: "update" },
        Title: "i18n:update_ytdlp",
        SubTitle: ytdlpPath,
        Icon: result.Results[0].Icon,
        Env: {} as Query["Env"]
      })
      expect(missing).toBeNull()
    } finally {
      process.env.PATH = originalPath
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})
