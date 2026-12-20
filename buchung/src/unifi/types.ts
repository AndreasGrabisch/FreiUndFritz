export interface UnifiDoor {
  id: string;
  name?: string;
}

export interface UnifiSyncResult {
  visitorId: string;
  pin: string;
}

export interface UnifiTransport {
  request(path: string, init?: RequestInit): Promise<Response>;
}