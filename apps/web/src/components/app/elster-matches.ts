export type Answer = { rejected: string[]; confirmed?: string };

const order = { unklar: 0, abweichend: 1, neu: 2, gleich: 3 };

export function resolveMatches<
  T extends { id: string; status: keyof typeof order; vorhanden: readonly { id: string }[] },
>(proposals: readonly T[], answers: ReadonlyMap<string, Answer>) {
  const taken = new Set([...answers.values()].map((answer) => answer.confirmed));
  return proposals
    .toSorted((a, b) => order[a.status] - order[b.status])
    .map((proposal) => {
      const answer = answers.get(proposal.id);
      let status = proposal.status;
      let own: T["vorhanden"][number] | undefined = proposal.vorhanden[0];
      if (status === "unklar") {
        own = proposal.vorhanden.find(({ id }) =>
          answer?.confirmed ? id === answer.confirmed : !taken.has(id) && !answer?.rejected.includes(id),
        );
        status = !own ? "neu" : answer?.confirmed ? "abweichend" : "unklar";
      }
      return { proposal, status, own, answer };
    });
}
