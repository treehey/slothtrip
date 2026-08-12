import { useEffect, useRef, useState } from "react";
import type { WorkspaceDocument } from "@slothtrip/core";
import { createStorage, type WorkspaceRecord } from "@slothtrip/storage";
import { probeSaveMessage } from "./M3PersistenceProbeState.js";

const PROBE_WORKSPACE_ID = "m3-refresh-probe";

function probeWorkspace(): WorkspaceRecord {
  const domain: WorkspaceDocument = {
    meta: { schemaVersion: "1.1.0", documentId: "m3-probe-document", revision: 1 },
    trip: {
      id: "m3-probe-trip",
      title: "M3 Refresh Probe",
      start_date: "2026-08-01",
      end_date: "2026-08-01",
      default_currency: "CNY"
    },
    travelersById: {},
    placesById: {},
    daysById: { "m3-probe-day": { id: "m3-probe-day", date: "2026-08-01" } },
    dayOrder: ["m3-probe-day"],
    itemsById: {},
    itemOrderByDayId: { "m3-probe-day": [] },
    transportSegmentsById: {},
    candidatesById: {},
    alternativeGroupsById: {},
    expensesById: {},
    tripExpenseIds: [],
    rootExtensions: {}
  };
  return {
    id: PROBE_WORKSPACE_ID,
    documentId: "m3-probe-document",
    schemaVersion: "1.1.0",
    baseRevision: 1,
    dirty: false,
    updatedAt: "2026-08-01T00:00:00.000Z",
    domain,
    ignoredIssueFingerprints: []
  };
}

/** E2E-only harness for the M3 browser refresh contract; it is not a Studio workbench surface. */
export function M3PersistenceProbe({ databaseName }: { databaseName: string }) {
  const [message, setMessage] = useState("loading");
  const createdDuringThisMount = useRef(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      let backend: Awaited<ReturnType<typeof createStorage>> | undefined;
      try {
        backend = await createStorage({ databaseName });
        const existing = await backend.repositories.workspaces.get(PROBE_WORKSPACE_ID);
        if (!active) return;
        if (existing.ok && existing.value !== undefined) {
          setMessage(
            createdDuringThisMount.current
              ? "saved M3 Refresh Probe"
              : `restored ${existing.value.domain.trip.title}`
          );
        } else {
          const saved = await backend.repositories.workspaces.save(probeWorkspace());
          const saveMessage = probeSaveMessage(saved.ok, backend.kind);
          if (saveMessage === "saved M3 Refresh Probe") createdDuringThisMount.current = true;
          if (active) setMessage(saveMessage);
        }
      } catch {
        if (active) setMessage("storage failed");
      } finally {
        backend?.repositories.close();
      }
    })();
    return () => {
      active = false;
    };
  }, [databaseName]);
  return <output data-testid="m3-persistence-probe">{message}</output>;
}
