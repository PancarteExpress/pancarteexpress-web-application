"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { AdminVerification, VerificationListFilter } from "@/lib/verification/server/verification.service";
import {
  confirmVerificationAction,
  getVerificationPhotosAction,
  listVerificationsAction,
  type VerificationPhoto,
} from "@/lib/verification/server/verification.actions";
import { aiVerdictSchema } from "@/lib/verification/verdict.schema";
import styles from "./VerificationTestView.module.css";
import { VERIFICATION_SEARCH_MAX } from "@/lib/verification/searchLimits";

/* TEMPORAIRE — section « gemini » du tableau de bord superAdmin ; textes en dur, à retirer ensuite */

/** Relecture de la base pendant que l'onglet est visible (le cron enregistre chaque minute) */
const REFRESH_MS = 30_000;

/** Au-delà, l'employé n'était probablement pas à l'adresse (seuil à valider avec l'équipe) */
const SUSPICIOUS_DISTANCE_METERS = 150;

function formatDate(date: Date | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleString("fr-CA", {
    timeZone: "America/Toronto",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function DistanceBadge({ meters }: { meters: number | null }) {
  if (meters === null) return <span className={`${styles.badge} ${styles.badgeUnknown}`}>Distance inconnue</span>;
  const suspicious = meters > SUSPICIOUS_DISTANCE_METERS;
  return (
    <span className={`${styles.badge} ${suspicious ? styles.badgeBad : styles.badgeOk}`}>
      {Math.round(meters)} m de l&apos;adresse{suspicious ? " — à vérifier" : ""}
    </span>
  );
}

function AnalysisBadge({ verification }: { verification: AdminVerification }) {
  const { status, verdict } = verification;
  if (status === "DONE" && verdict === "PASS") return <span className={`${styles.badge} ${styles.badgeOk}`}>IA : conforme</span>;
  if (status === "DONE" && verdict === "FAIL") return <span className={`${styles.badge} ${styles.badgeBad}`}>IA : non conforme</span>;
  if (status === "DONE") return <span className={`${styles.badge} ${styles.badgeUnknown}`}>IA : incertain</span>;
  if (status === "ERROR") return <span className={`${styles.badge} ${styles.badgeBad}`}>IA : erreur</span>;
  return <span className={`${styles.badge} ${styles.badgeInfo}`}>Analyse IA : en attente</span>;
}

/** Résultat de l'IA : résumé, confiance et une ligne par critère (findings revalidé : colonne Json) */
function AnalysisDetails({ verification }: { verification: AdminVerification }) {
  const v = verification;
  if (v.status === "ERROR") return <p className={styles.error}>Erreur d&apos;analyse : {v.lastError ?? "inconnue"}</p>;
  if (v.status !== "DONE" || !v.summary) return null;

  const findings = aiVerdictSchema.shape.findings.safeParse(v.findings);
  return (
    <div className={styles.analysis}>
      <p className={styles.note}>
        {v.summary}
        {v.confidence !== null && <span className={styles.muted}> (confiance : {Math.round(v.confidence * 100)} %)</span>}
      </p>
      {findings.success && findings.data.length > 0 && (
        <ul className={styles.findings}>
          {findings.data.map((f, i) => (
            <li key={i} className={f.ok ? styles.findingOk : styles.findingBad}>
              <strong>{f.criterion}</strong> — demandé : {f.expected || "—"} · observé : {f.observed || "—"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VerificationCard({
  verification,
  photos,
  onConfirm,
}: {
  verification: AdminVerification;
  /** undefined = liens pas encore reçus d'OptimoRoute */
  photos: VerificationPhoto[] | undefined;
  onConfirm: (id: string) => Promise<void>;
}) {
  const v = verification;
  const [isConfirming, startConfirm] = useTransition();
  // L'IA a répondu : un verdict, ou une panne (considérée comme une réponse)
  const aiAnswered = v.status === "DONE" || v.status === "ERROR";

  return (
    <article className={styles.task}>
      <header className={styles.taskHead}>
        <span className={styles.orderNo}>{v.orderNo ?? "Sans numéro"}</span>
        
        {v.isOpenHouseRemoval && <span className={styles.pill}>Retrait visite libre</span>}
        
        <span className={styles.pill}>Terminée : {formatDate(v.completedAt)}</span>
        
        <DistanceBadge meters={v.distanceMeters} />
        <AnalysisBadge verification={v} />
        <span className={styles.pill}>
          {v.addressNumber === null
            ? "Formulaire introuvable : service analysée d'après les notes"
            : "Formulaire trouvé : service analysée d'après le formulaire"}
        </span>
        {v.reviewedAt ? (
          <span className={`${styles.badge} ${styles.badgeInfo} ${styles.reviewed}`}>
            Confirmé : {formatDate(v.reviewedAt)}
          </span>
        ) : (
          <button
            type="button"
            className={styles.confirmButton}
            disabled={!aiAnswered || isConfirming}
            title={aiAnswered ? undefined : "Disponible après la réponse de l'IA"}
            onClick={() => startConfirm(() => onConfirm(v.id))}
          >
            {isConfirming ? "Confirmation…" : "Confirmer"}
          </button>
        )}
      </header>

      <AnalysisDetails verification={v} />

      {v.fetchError && <p className={styles.error}>{v.fetchError}</p>}
            {v.orderNotes && (
        <p className={styles.note}>
          <strong>Notes de la tâche :</strong> {v.orderNotes}
        </p>
      )}
      {v.note && (
        <p className={styles.note}>
          <strong>Notes prises lors de l&apos;exécution du service :</strong> {v.note}
        </p>
      )}

      {v.photoCount === 0 || photos?.length === 0 ? (
        <p className={styles.muted}>Aucune photo.</p>
      ) : photos === undefined ? (
        <p className={styles.muted}>Chargement de {v.photoCount} photo(s)…</p>
      ) : (
        <div className={styles.photos}>
          {photos.map((photo, i) => (
            <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer noopener" className={styles.photoLink}>
              {/* Lien CloudFront signé, temporaire : pas de next/image (domaine externe, pas d'optimisation voulue) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                alt={`Photo ${i + 1} de ${v.orderNo ?? "la tâche"}`}
                className={styles.photo}
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            </a>
          ))}
        </div>
      )}

      <p className={styles.muted}>
        Numéro PE : {v.addressNumber ?? "—"} · id OptimoRoute : {v.optimoId}
      </p>
    </article>
  );
}

/** Liste des tâches d'un onglet : toConfirm = « Analyse Gemini » ; confirmed = « Confirmation » */
function VerificationList({ filter, search }: { filter: VerificationListFilter; search: string }) {
  const [verifications, setVerifications] = useState<AdminVerification[] | null>(null);
  const [photos, setPhotos] = useState<Record<string, VerificationPhoto[]>>({});
  const [lastReadAt, setLastReadAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Tâches dont les liens de photos ont déjà été demandés : chaque tâche n'est demandée qu'une fois
  const requestedPhotoIds = useRef(new Set<string>());
  // Évite deux lectures en même temps (intervalle + retour sur l'onglet, double effet du mode strict)
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const list = await listVerificationsAction(filter, search);
      if (!list.ok) {
        setError(list.error);
        return;
      }
      setError(null);
      setVerifications(list.verifications);
      setLastReadAt(new Date());

      const missing = list.verifications
        .filter((v) => v.photoCount > 0 && !requestedPhotoIds.current.has(v.optimoId))
        .map((v) => v.optimoId);
      if (missing.length === 0) return;

      missing.forEach((id) => requestedPhotoIds.current.add(id));
      const result = await getVerificationPhotosAction(missing);
      if (!result.ok) {
        missing.forEach((id) => requestedPhotoIds.current.delete(id)); // redemandées à la prochaine lecture
        setError(`Photos : ${result.error}`);
        return;
      }
      setPhotos((prev) => ({ ...prev, ...result.photos }));
    } finally {
      loading.current = false;
    }
  }, [filter, search]);

  const confirm = useCallback(
    async (id: string) => {
      const result = await confirmVerificationAction(id);
      if (!result.ok) setError(`Confirmation : ${result.error}`);
      await load(); // affiche la confirmation (ou la nouvelle analyse) enregistrée en base
    },
    [load],
  );

  useEffect(() => {
    void load();

    // Pas de lecture quand l'onglet est caché (évite de réveiller Neon pour rien)
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const interval = setInterval(refreshIfVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [load]);

  return (
    <>
      {filter === 'toConfirm' && <p className={styles.muted}>
        Mise à jour automatique toutes les {REFRESH_MS / 1000} s · Dernière lecture :{" "}
        {lastReadAt ? lastReadAt.toLocaleTimeString("fr-CA") : "—"}
        {verifications && ` · ${verifications.length} tâche(s)`}
        {verifications && search && ` pour « ${search} »`}
      </p>}

      {error && <p className={styles.error}>Échec : {error}</p>}

      {verifications === null ? (
        <p className={styles.muted}>Chargement…</p>
      ) : verifications.length === 0 ? (
        <p className={styles.muted}>
          {search
            ? `Aucune tâche trouvée pour « ${search} ».`
            : filter === "confirmed"
              ? "Aucune tâche confirmée pour l'instant."
              : "Aucune tâche à confirmer pour l'instant."}
        </p>
      ) : (
        verifications.map((v) => (
          <VerificationCard key={v.id} verification={v} photos={photos[v.optimoId]} onConfirm={confirm} />
        ))
      )}
    </>
  );
}

/** Délai après la dernière frappe avant de lancer la recherche */
const SEARCH_DELAY_MS = 300;

export function VerificationTestView() {
  const [tab, setTab] = useState<"gemini" | "confirmation">("gemini");
  // query : ce qui est tapé ; search : la recherche lancée, après SEARCH_DELAY_MS sans frappe
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className={styles.panel}>
      <fieldset className={styles.fieldset}>
        <div className={styles.radioGroup}>
          <label className={styles.radioLabel}>
            <input
              className={styles.radioInput}
              type="radio"
              name="verificationTab"
              value="gemini"
              checked={tab === "gemini"}
              onChange={() => setTab("gemini")}
            />
            <span className={styles.radioButton} style={{ borderRadius: "10px 0 0 10px" }}>
              Analyse Gemini
            </span>
          </label>
          <label className={styles.radioLabel}>
            <input
              className={styles.radioInput}
              type="radio"
              name="verificationTab"
              value="confirmation"
              checked={tab === "confirmation"}
              onChange={() => setTab("confirmation")}
            />
            <span className={styles.radioButton} style={{ borderRadius: "0 10px 10px 0" }}>
              Confirmation
            </span>
          </label>
        </div>

        <input
          type="search"
          className={styles.search}
          aria-label="Rechercher un numéro de tâche"
          placeholder="Rechercher un numéro (ex. 11713, PE-11713)"
          maxLength={VERIFICATION_SEARCH_MAX}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </fieldset>

      {/* key : chaque onglet et chaque recherche repart d'une liste vide et relit sa propre liste */}
      <VerificationList
        key={`${tab}:${search}`}
        filter={tab === "confirmation" ? "confirmed" : "toConfirm"}
        search={search}
      />
    </div>
  );
}