import { callAuthApi } from "./api";
import { useStore } from "../stores";

export const PLAYER_NOTE_MAX_BYTES = 2000;

export function utf8ByteLength(text) {
  return new TextEncoder().encode(text).length;
}

export function hasPlayerNote(globalMe, subjectId) {
  if (!globalMe || subjectId == null || subjectId === "") {
    return false;
  }
  const list = globalMe.playerNoteSubjects;
  if (!Array.isArray(list)) {
    return false;
  }
  return list.includes(subjectId);
}

function patchGlobalMe(patchFn) {
  const { setGlobalMe, globalMe } = useStore.getState();
  if (!globalMe) {
    return null;
  }
  const newMe = JSON.parse(JSON.stringify(globalMe));
  patchFn(newMe);
  setGlobalMe(newMe);
  return newMe;
}

export function applyPlayerNoteSubjectsFromPayload(globalMe, payload) {
  if (!payload || !Array.isArray(payload.playerNoteSubjects)) {
    return globalMe;
  }
  return { ...globalMe, playerNoteSubjects: payload.playerNoteSubjects };
}

async function parseAuthBody(res) {
  if (!res || res.status !== 200) {
    return { ok: false, cancelled: res == null };
  }
  const result = await res.json();
  if (result.statusCode !== 200) {
    let message = `Request failed (${result.statusCode})`;
    try {
      const body =
        typeof result.body === "string"
          ? JSON.parse(result.body)
          : result.body;
      message = body?.message || message;
    } catch {
      // keep default
    }
    return { ok: false, error: message };
  }
  let payload = result.body;
  if (typeof payload === "string") {
    payload = JSON.parse(payload);
  }
  return { ok: true, payload };
}

export async function fetchPlayerPersonalNote(subjectId) {
  const res = await callAuthApi("get_player_note", { subjectId });
  const parsed = await parseAuthBody(res);
  if (!parsed.ok) {
    return parsed;
  }
  return {
    ok: true,
    note:
      typeof parsed.payload?.note === "string" ? parsed.payload.note : null,
  };
}

export async function savePlayerPersonalNote(subjectId, note) {
  const res = await callAuthApi("update_player_note", {
    subjectId,
    note: note ?? "",
  });
  const parsed = await parseAuthBody(res);
  if (!parsed.ok) {
    return parsed;
  }
  patchGlobalMe((me) => {
    if (Array.isArray(parsed.payload?.playerNoteSubjects)) {
      me.playerNoteSubjects = parsed.payload.playerNoteSubjects;
    } else {
      const subjects = new Set(
        Array.isArray(me.playerNoteSubjects) ? me.playerNoteSubjects : []
      );
      const hasText =
        typeof note === "string" && note.trim().length > 0;
      if (hasText) {
        subjects.add(subjectId);
      } else {
        subjects.delete(subjectId);
      }
      me.playerNoteSubjects = [...subjects];
    }
  });
  return {
    ok: true,
    note:
      parsed.payload?.note === undefined || parsed.payload?.note === null
        ? null
        : parsed.payload.note,
  };
}