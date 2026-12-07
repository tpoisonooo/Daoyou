export class WorldSimulationAgentError extends Error {
  constructor(
    readonly code: 'agent_disabled' | 'agent_output_invalid',
    message: string,
  ) {
    super(message);
    this.name = 'WorldSimulationAgentError';
  }
}

export class WorldSimulationAgentDisabledError extends WorldSimulationAgentError {
  constructor(message: string) {
    super('agent_disabled', message);
    this.name = 'WorldSimulationAgentDisabledError';
  }
}

export class WorldSimulationAgentOutputError extends WorldSimulationAgentError {
  constructor(message: string) {
    super('agent_output_invalid', message);
    this.name = 'WorldSimulationAgentOutputError';
  }
}
