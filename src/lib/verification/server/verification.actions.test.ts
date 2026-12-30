import { beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.hoisted(() => vi.fn());
const listVerificationsForAdmin = vi.hoisted(() => vi.fn());
const markVerificationReviewed = vi.hoisted(() => vi.fn());
const getOptimoCompletionDetails = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/app/auth", () => ({ auth: authMock }));
vi.mock("./verification.service", () => ({
  listVerificationsForAdmin,
  markVerificationReviewed,
  VERIFICATION_LIST_FILTERS: ["toConfirm", "confirmed"],
}));

const analyzeVerification = vi.hoisted(() => vi.fn());
vi.mock("./analyzeVerification", () => ({ analyzeVerification }));

vi.mock("@/lib/optimoroute/server/client", () => ({ getOptimoCompletionDetails, MAX_COMPLETION_ORDERS: 500 }));

const { listVerificationsAction, getVerificationPhotosAction, analyzeVerificationAction, confirmVerificationAction } = await import("./verification.actions");

const nonSuperAdminSessions = [null, { user: { id: "u1", role: "groupAdmin" } }, { user: { id: "u1", role: "user" } }];

beforeEach(() => {
  vi.clearAllMocks();
  authMock.mockResolvedValue({ user: { id: "sa", role: "superAdmin" } });
});

describe("listVerificationsAction", () => {
    it("recherche par numéro, espaces retirés", async () => {
    listVerificationsForAdmin.mockResolvedValue([]);
    await listVerificationsAction("toConfirm", "  PE-11713 ");
    expect(listVerificationsForAdmin).toHaveBeenCalledWith("toConfirm", "PE-11713");
  });

  it("refuse une recherche trop longue", async () => {
    await expect(listVerificationsAction("toConfirm", "x".repeat(51))).resolves.toEqual({
      ok: false,
      error: "Données invalides.",
    });
    expect(listVerificationsForAdmin).not.toHaveBeenCalled();
  });
  
  it.each(nonSuperAdminSessions)("refuse tout autre rôle que superAdmin (%o)", async (session) => {
    authMock.mockResolvedValue(session);
    await expect(listVerificationsAction()).resolves.toEqual({ ok: false, error: "Non autorisé." });
    expect(listVerificationsForAdmin).not.toHaveBeenCalled();
  });

  it("renvoie la liste à confirmer par défaut", async () => {
    const rows = [{ id: "v1", orderNo: "PE-1" }];
    listVerificationsForAdmin.mockResolvedValue(rows);
    await expect(listVerificationsAction()).resolves.toEqual({ ok: true, verifications: rows });
    expect(listVerificationsForAdmin).toHaveBeenCalledWith("toConfirm", "");
  });

  it("renvoie les tâches confirmées", async () => {
    listVerificationsForAdmin.mockResolvedValue([]);
    await expect(listVerificationsAction("confirmed")).resolves.toEqual({ ok: true, verifications: [] });
    expect(listVerificationsForAdmin).toHaveBeenCalledWith("confirmed", "");
  });

  it("refuse un filtre inconnu", async () => {
    await expect(listVerificationsAction("tout" as never)).resolves.toEqual({ ok: false, error: "Données invalides." });
    expect(listVerificationsForAdmin).not.toHaveBeenCalled();
  });
});

describe("getVerificationPhotosAction", () => {
  it.each(nonSuperAdminSessions)("refuse tout autre rôle que superAdmin (%o)", async (session) => {
    authMock.mockResolvedValue(session);
    await expect(getVerificationPhotosAction(["a"])).resolves.toEqual({ ok: false, error: "Non autorisé." });
    expect(getOptimoCompletionDetails).not.toHaveBeenCalled();
  });

  it.each([[[]], [["x".repeat(65)]], [Array.from({ length: 501 }, (_, i) => `id-${i}`)], ["pas un tableau"]])(
    "refuse des identifiants invalides (%#)",
    async (ids) => {
      await expect(getVerificationPhotosAction(ids as string[])).resolves.toEqual({ ok: false, error: "Données invalides." });
      expect(getOptimoCompletionDetails).not.toHaveBeenCalled();
    },
  );

  it("demande par id, sans doublon, et renvoie les photos par tâche", async () => {
    getOptimoCompletionDetails.mockResolvedValue({
      ok: true,
      orders: [
        { id: "a", success: true, data: { status: "success", form: { images: [{ url: "https://x.test/1.jpg", type: "image/jpeg" }] } } },
        { id: "b", success: true, data: { status: "success", form: null } },
        { id: "c", success: false, code: "ERR_ORD_NOT_FOUND" },
      ],
    });

    const result = await getVerificationPhotosAction(["a", "b", "c", "a"]);

    expect(getOptimoCompletionDetails).toHaveBeenCalledWith([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(result).toEqual({
      ok: true,
      photos: { a: [{ url: "https://x.test/1.jpg", type: "image/jpeg" }], b: [] },
    });
  });

  it("renvoie l'erreur d'OptimoRoute", async () => {
    getOptimoCompletionDetails.mockResolvedValue({ ok: false, error: "fetch failed" });
    await expect(getVerificationPhotosAction(["a"])).resolves.toEqual({ ok: false, error: "fetch failed" });
  });
});

describe("analyzeVerificationAction", () => {
  it.each(nonSuperAdminSessions)("refuse tout autre rôle que superAdmin (%o)", async (session) => {
    authMock.mockResolvedValue(session);
    await expect(analyzeVerificationAction("v1")).resolves.toEqual({ ok: false, error: "Non autorisé." });
    expect(analyzeVerification).not.toHaveBeenCalled();
  });

  it.each(["", "x".repeat(65)])("refuse un identifiant invalide (« %s »)", async (id) => {
    await expect(analyzeVerificationAction(id)).resolves.toEqual({ ok: false, error: "Données invalides." });
    expect(analyzeVerification).not.toHaveBeenCalled();
  });

  it("lance l'analyse et renvoie son résultat", async () => {
    analyzeVerification.mockResolvedValue({ ok: true, verdict: "PASS", usedAi: true });
    await expect(analyzeVerificationAction("v1")).resolves.toEqual({ ok: true, verdict: "PASS", usedAi: true });
    expect(analyzeVerification).toHaveBeenCalledWith("v1");
  });
});

describe("confirmVerificationAction", () => {
  it.each(nonSuperAdminSessions)("refuse tout autre rôle que superAdmin (%o)", async (session) => {
    authMock.mockResolvedValue(session);
    await expect(confirmVerificationAction("v1")).resolves.toEqual({ ok: false, error: "Non autorisé." });
    expect(markVerificationReviewed).not.toHaveBeenCalled();
  });

  it.each(["", "x".repeat(65)])("refuse un identifiant invalide (« %s »)", async (id) => {
    await expect(confirmVerificationAction(id)).resolves.toEqual({ ok: false, error: "Données invalides." });
    expect(markVerificationReviewed).not.toHaveBeenCalled();
  });

  it("confirme la tâche", async () => {
    markVerificationReviewed.mockResolvedValue("ok");
    await expect(confirmVerificationAction("v1")).resolves.toEqual({ ok: true });
    expect(markVerificationReviewed).toHaveBeenCalledWith("v1");
  });

  it.each([
    ["notFound", "Tâche introuvable."],
    ["notAnalyzed", "L'IA n'a pas encore répondu pour cette tâche."],
    ["alreadyReviewed", "Cette tâche est déjà confirmée."],
    ["changed", "L'analyse vient de changer : vérifie la nouvelle réponse avant de confirmer."],
  ])("refus « %s » : message clair", async (reason, error) => {
    markVerificationReviewed.mockResolvedValue(reason);
    await expect(confirmVerificationAction("v1")).resolves.toEqual({ ok: false, error });
  });
});