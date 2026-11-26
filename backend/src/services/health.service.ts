export function getHealthStatus(): { status: 'ok'; service: string } {
  return {
    status: 'ok',
    service: 'VeriTrace API',
  };
}
