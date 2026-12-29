import { getMeeting } from "@pma/db";

export default defineEventHandler(async (event) => {
  publicQuery(event, []);
  const m = publicRecord(
    await getMeeting(useDb(event), getRouterParam(event, "id") ?? ""),
  );
  const url = siteOrigin(event) + meetingPath(m);
  return {
    id: m.id,
    title: m.displayTitle,
    url,
    sourceUrl: m.url,
    startAt: m.startAt,
    endAt: m.endAt,
    timeZone: m.timeZone,
    status: m.status,
    location: m.location,
    bodies: m.bodies.map((b) => ({ id: b.id, name: b.name })),
    agendaItems: m.agendaItems.map((a) => ({
      id: a.id,
      number: a.number,
      title: a.title,
      description: a.description,
      url: url + "#" + a.id,
    })),
    records: m.artifacts.map((a) => ({
      id: a.id,
      title: a.title,
      type: a.type,
      agendaItemId: a.agendaItemId,
      provenance: a.provenance,
    })),
  };
});
