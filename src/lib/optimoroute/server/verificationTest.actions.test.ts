import { beforeEach, describe, expect, it, vi } from "vitest";
 
const authMock = vi.hoisted(() => vi.fn());
const fetchCompletedTasks = vi.hoisted(() => vi.fn());
 
vi.mock("server-only", () => ({}));
vi.mock("@/app/auth", () => ({ auth: authMock }));
vi.mock("./completedTasks", () => ({ fetchCompletedTasks }));
 
const { pollCompletedTasksTestAction } = await import("./verificationTest.actions");
 
const poll = { ok: true, tag: "t2", remainingEvents: 0, tasks: [], raw: { events: [], completions: [] } };
 
beforeEach(() => {
  vi.clearAllMocks();
  authMock.mockResolvedValue({ user: { id: "sa", role: "superAdmin" } });
  fetchCompletedTasks.mockResolvedValue(poll);
});
 
describe("pollCompletedTasksTestAction", () => {
  it.each([null, { user: { id: "u1", role: "groupAdmin" } }, { user: { id: "u1", role: "user" } }])(
    "refuse tout autre rôle que superAdmin sans appeler OptimoRoute (%o)",
    async (session) => {
      authMock.mockResolvedValue(session);
      await expect(pollCompletedTasksTestAction(null)).resolves.toEqual({ ok: false, error: "Non autorisé." });
      expect(fetchCompletedTasks).not.toHaveBeenCalled();
    },
  );
 
  it("premier appel : sans tag", async () => {
    await expect(pollCompletedTasksTestAction(null)).resolves.toEqual({ ok: true, poll });
    expect(fetchCompletedTasks).toHaveBeenCalledWith(undefined);
  });
 
  it("transmet le tag", async () => {
    await pollCompletedTasksTestAction("t1");
    expect(fetchCompletedTasks).toHaveBeenCalledWith("t1");
  });
 
  it("refuse un tag invalide", async () => {
    await expect(pollCompletedTasksTestAction("x".repeat(501))).resolves.toEqual({ ok: false, error: "Données invalides." });
    await expect(pollCompletedTasksTestAction(42 as unknown as string)).resolves.toEqual({ ok: false, error: "Données invalides." });
    expect(fetchCompletedTasks).not.toHaveBeenCalled();
  });
 
  it("renvoie l'erreur d'OptimoRoute", async () => {
    fetchCompletedTasks.mockResolvedValue({ ok: false, error: "get_events : fetch failed" });
    await expect(pollCompletedTasksTestAction(null)).resolves.toEqual({ ok: false, error: "get_events : fetch failed" });
  });
});
 