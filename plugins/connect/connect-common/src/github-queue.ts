export function enqueuePullRequest(pullRequestId: string, expectedHeadOid: string) {
  return {
    query: `mutation EnqueuePullRequest($pullRequestId: ID!, $expectedHeadOid: GitObjectID!) {
      enqueuePullRequest(input: { pullRequestId: $pullRequestId, expectedHeadOid: $expectedHeadOid }) {
        mergeQueueEntry { id position state }
      }
    }`,
    variables: { pullRequestId, expectedHeadOid },
  };
}
export type GithubQueueResult = {
  data?: { enqueuePullRequest?: { mergeQueueEntry?: { id: string; position?: number | null } | null } | null };
  errors?: { message: string }[];
};
export function alreadyInMergeQueue(message: string) {
  return /already (?:in|on|added to) (?:the )?(?:merge )?queue|already (?:en)?queued/i.test(message);
}
