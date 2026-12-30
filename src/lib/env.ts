export const env = {
  get appUrl() { return (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, ''); },
  get agentUrl() { return process.env.AGENT_URL ?? ''; },
  get agentSecret() { return process.env.AGENT_SECRET ?? ''; },
  get spriteToken() { return process.env.SPRITE_TOKEN ?? ''; },
  get appKey() { return process.env.APP_KEY ?? ''; },
  get setupToken() { return process.env.SETUP_TOKEN ?? ''; },
  /** Repositories the organisation's GitHub connector may serve. Matches the connector's own endpoint allowlist. */
  usesConnector: (repo: string) => { const p = process.env.CONNECTOR_REPO; return !!p && (repo === p || repo.startsWith(p + '-')); },
};
