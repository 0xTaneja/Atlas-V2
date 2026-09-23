import { useEffect, useRef, useState } from "react";
import InfiniteScroll from "./InfiniteScroll";
import type { Proposal } from "../shared/model";
import type { ProposalContent } from "../shared/proposal-content";
import { geoProposalUrl } from "../shared/spaces";

function Change({
  label,
  before,
  after,
}: {
  label: string;
  before: string | null;
  after: string | null;
}) {
  return (
    <div className="proposal-change">
      <h5>{label}</h5>
      <div className="change-values">
        <div className="change-before">
          <small>Before</small>
          <p>{before ?? <em>Not set</em>}</p>
        </div>
        <div className="change-after">
          <small>Proposed</small>
          <p>{after ?? <em>Removed</em>}</p>
        </div>
      </div>
    </div>
  );
}
export default function ProposalChanges({ proposal }: { proposal: Proposal }) {
  const [content, setContent] = useState<ProposalContent | null>(null);
  const [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const current = useRef(proposal.id);
  current.current = proposal.id;
  async function load(cursor?: string) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/proposals/${encodeURIComponent(proposal.id)}/content?${new URLSearchParams({ spaceId: proposal.spaceId, ...(cursor ? { cursor } : {}) })}`,
        { signal: controller.signal },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Could not load this proposal.");
      if (current.current !== proposal.id || controller.signal.aborted) return;
      if (cursor && content && data.version !== content.version)
        throw new Error(
          "This proposal changed while you were reading. Reopen it to load the latest version.",
        );
      setContent((old) => ({
        ...data,
        entities:
          cursor && old
            ? [
                ...new Map(
                  [...old.entities, ...data.entities].map((e) => [
                    e.entityId,
                    e,
                  ]),
                ).values(),
              ]
            : data.entities,
      }));
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    setContent(null);
    void load();
    return () => request.current?.abort();
  }, [proposal.id, proposal.spaceId]);
  return (
    <section
      className="proposal-reader"
      aria-label="Proposed data"
      aria-busy={busy}
    >
      <header>
        <div>
          <span className="eyebrow">FROM GEO</span>
          <h3>Proposed data</h3>
        </div>
        {content && (
          <span>
            {content.pagination.totalEntities.toLocaleString()}{" "}
            {content.pagination.totalEntities === 1 ? "entity" : "entities"}
          </span>
        )}
      </header>
      {content && (
        <p className="data-note">
          Latest source version {content.version} ·{" "}
          {content.status.toLowerCase().replaceAll("_", " ")}.{" "}
          {content.version !== proposal.version &&
            "The saved proposal summary above is an older version."}{" "}
          Changes show the proposal’s source comparison.
        </p>
      )}
      {error && (
        <div className="proposal-reader-error" role="alert">
          <p>{error}</p>
          <button
            className="secondary"
            onClick={() => void load(content?.pagination.cursor ?? undefined)}
          >
            Retry
          </button>{" "}
          <a
            href={geoProposalUrl(proposal.spaceId, proposal.id)}
            target="_blank"
            rel="noreferrer"
          >
            Open in Geo ↗
          </a>
        </div>
      )}
      {!!content?.entities.length && (
        // Changes scroll in their own panel: the proposal timeline and actions
        // below stay reachable however many pages load.
        <div className="changed-entities">
          {content.entities.map((entity) => (
            <article className="changed-entity" key={entity.entityId}>
              <h4>{entity.name || "Untitled entity"}</h4>
              {entity.values.map((value, i) => (
                <Change
                  key={`${value.propertyId}:${i}`}
                  label={value.propertyName || `Property ${value.propertyId}`}
                  before={value.before}
                  after={value.after}
                />
              ))}
              {entity.relations.map((relation) => (
                <Change
                  key={relation.relationId}
                  label={`${relation.typeName || "Relation"} · ${relation.changeType.toLowerCase()}`}
                  before={
                    relation.before
                      ? (relation.before.toEntityName ||
                          relation.before.toEntityId) +
                        (relation.before.position
                          ? ` · position ${relation.before.position}`
                          : "")
                      : null
                  }
                  after={
                    relation.after
                      ? (relation.after.toEntityName ||
                          relation.after.toEntityId) +
                        (relation.after.position
                          ? ` · position ${relation.after.position}`
                          : "")
                      : null
                  }
                />
              ))}
              {entity.blocks.map((block) => (
                <Change
                  key={block.id}
                  label={block.type.replace("Block", " block")}
                  before={block.before}
                  after={block.after}
                />
              ))}
              <details className="source-details">
                <summary>Entity reference</summary>
                <code>{entity.entityId}</code>
              </details>
            </article>
          ))}
          {!error && (
            <InfiniteScroll
              shown={content.entities.length}
              total={Math.max(
                content.pagination.totalEntities,
                content.entities.length,
              )}
              more={content.pagination.hasMore}
              busy={busy}
              noun="changed entities"
              onMore={() => void load(content.pagination.cursor ?? undefined)}
            />
          )}
        </div>
      )}
      {busy && !content && (
        <p className="reader-loading" role="status">
          Loading proposed data from Geo…
        </p>
      )}
      {content && !content.entities.length && !busy && (
        <p className="reader-empty">
          This proposal has no entity changes in Geo’s data comparison.
          Membership and permission changes are listed in the proposal actions.
        </p>
      )}
    </section>
  );
}
