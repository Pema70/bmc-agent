import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProjectAccess: vi.fn(),
  prepareChatTurn: vi.fn(),
  runAgentTurn: vi.fn(),
}));

vi.mock("@/lib/auth/permissions", () => ({ getProjectAccess: mocks.getProjectAccess }));
vi.mock("@/lib/ai/chat-agent", () => ({ prepareChatTurn: mocks.prepareChatTurn }));
vi.mock("@/lib/ai/agent-entry", () => ({ runAgentTurn: mocks.runAgentTurn }));

import { POST } from "@/app/api/chat/route";

const body = { projectId: "p1", variantId: "v1", message: "Chcę otworzyć kawiarnię" };
const request = () =>
  new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("POST /api/chat: AGENT_MODE", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProjectAccess.mockResolvedValue({ ok: true, session: { user: { id: "u1" } }, projectId: "p1", role: "EDITOR" });
    mocks.prepareChatTurn.mockResolvedValue({ ok: true, turn: { assistantId: "a1" } });
    mocks.runAgentTurn.mockResolvedValue({ stream: new ReadableStream({ start: (c) => c.close() }), finished: Promise.resolve({ status: "completed" }) });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("zła wartość: 500 CONFIG, przed prepareChatTurn (nic nie zapisane)", async () => {
    vi.stubEnv("AGENT_MODE", "wiele");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(request());

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: "CONFIG" });
    expect(mocks.prepareChatTurn).not.toHaveBeenCalled();
    expect(mocks.runAgentTurn).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("multi ze złą konfiguracją trybu multi (MULTI_MAX_PARALLEL): 500 CONFIG, przed prepareChatTurn", async () => {
    vi.stubEnv("AGENT_MODE", "multi");
    vi.stubEnv("MULTI_MAX_PARALLEL", "0");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(request());

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: "CONFIG" });
    expect(mocks.prepareChatTurn).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("single ignoruje zmienne trybu multi (nawet błędne)", async () => {
    vi.stubEnv("AGENT_MODE", "single");
    vi.stubEnv("MULTI_MAX_PARALLEL", "0");

    expect((await POST(request())).status).toBe(200);
  });

  it("domyślnie single trafia do dyspozytora", async () => {
    vi.stubEnv("AGENT_MODE", "");

    expect((await POST(request())).status).toBe(200);
    expect(mocks.runAgentTurn).toHaveBeenCalledWith({ assistantId: "a1" }, expect.objectContaining({ mode: "single" }));
  });

  it("multi trafia do dyspozytora z trybem multi", async () => {
    vi.stubEnv("AGENT_MODE", "multi");

    expect((await POST(request())).status).toBe(200);
    expect(mocks.runAgentTurn).toHaveBeenCalledWith({ assistantId: "a1" }, expect.objectContaining({ mode: "multi" }));
  });
});
