import { Words } from "../components/Motion";
import { SealFor, useRingFocus } from "../components/Seal";
import { Empty, EmptyMark, ErrorNote, Loading, StatusPill } from "../components/ui";
import { REASON_TEXT, api } from "../lib/api";
import { REALM } from "../lib/config";
import { shortAddr } from "../lib/format";
import { useApp, useLoad } from "../state";
import { RecordDetail } from "./Passport";

export function RecordPage({ id }: { id: number }) {
  const { net } = useApp();
  const r = useLoad(() => api.attestation(net, id), [net, id]);
  const holder = useLoad(() => (r.data ? api.profile(net, r.data.subject) : Promise.resolve(null)), [net, r.data?.subject]);
  const focus = useRingFocus();
  return (
    <section className="page">
      {r.loading && !r.data ? (
        <Loading />
      ) : r.error ? (
        <ErrorNote message={r.error} />
      ) : !r.data ? (
        <Empty title={`Record No. ${id} not found`} art={<EmptyMark inputs={{ kind: "record", issuer: REALM, record: id, holder: "nobody" }} caption={`No. ${String(id).padStart(4, "0")} · not in the register`} />}>
          <p>No attestation with this number exists on {net.label}.</p>
        </Empty>
      ) : (
        <article className="record">
          <figure className="record-plate" data-reveal="seal" data-ring={focus.ring ?? undefined} {...focus.handlers}>
            <div className="record-seal">
              <SealFor a={r.data} size={460} rim />
            </div>
          </figure>
          <div className="record-body">
            <h1 className="record-title" data-reveal="words">
              <Words text={r.data.title} />
            </h1>
            <p className="record-state" data-reveal="up">
              <StatusPill a={r.data} />
              <span>{REASON_TEXT[r.data.reason]}</span>
            </p>
            <p className="record-holder" data-reveal="up">
              Held by <a href={`#/u/${r.data.subject}`}>{holder.data?.displayName ?? shortAddr(r.data.subject)}</a>
            </p>
            <div data-reveal="up">
              <RecordDetail a={r.data} standalone />
            </div>
          </div>
        </article>
      )}
    </section>
  );
}
