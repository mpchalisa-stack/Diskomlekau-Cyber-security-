import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection } from 'peerjs';
import type { ClientAuditPayload, MasterCommand, PeerWireMessage } from '../types/audit';

const PEER_PREFIX = 'mobiledcs-v1-';

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function extractRoomCodeFromScan(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  const uriMatch = trimmed.match(/MOBILEDCS:\/\/PAIR\/([A-Z0-9]{6})/);
  if (uriMatch) return uriMatch[1];
  const plainMatch = trimmed.match(/\b([A-Z0-9]{6})\b/);
  if (plainMatch) return plainMatch[1];
  return trimmed.replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export type PeerConnectionState =
  | 'idle'
  | 'initializing'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export function useMasterPeer(onClientPayload: (payload: ClientAuditPayload) => void) {
  const [roomCode, setRoomCode] = useState<string>(() => generateRoomCode());
  const [status, setStatus] = useState<PeerConnectionState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [connectedClientPeerId, setConnectedClientPeerId] = useState<string | null>(null);

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const onPayloadRef = useRef(onClientPayload);
  onPayloadRef.current = onClientPayload;

  const cleanup = useCallback(() => {
    try {
      connRef.current?.close();
    } catch {
      // ignore
    }
    connRef.current = null;
    try {
      peerRef.current?.destroy();
    } catch {
      // ignore
    }
    peerRef.current = null;
    setConnectedClientPeerId(null);
  }, []);

  const startHost = useCallback(
    (codeOverride?: string) => {
      cleanup();
      const targetCode = codeOverride || roomCode;
      setStatus('initializing');
      setErrorMessage(null);

      try {
        const peer = new Peer(`${PEER_PREFIX}${targetCode}`, {
          debug: 0,
          config: {
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' },
            ],
          },
        });
        peerRef.current = peer;

        peer.on('open', () => {
          setStatus('waiting');
        });

        peer.on('connection', (conn) => {
          if (connRef.current && connRef.current.open) {
            try {
              connRef.current.close();
            } catch {
              // ignore
            }
          }
          connRef.current = conn;
          setConnectedClientPeerId(conn.peer);

          conn.on('open', () => {
            setStatus('connected');
            setErrorMessage(null);
          });

          conn.on('data', (raw) => {
            const msg = raw as PeerWireMessage;
            if (msg && msg.kind === 'CLIENT_AUDIT_SYNC') {
              onPayloadRef.current(msg.payload);
            } else if (msg && msg.kind === 'HEARTBEAT_PING') {
              conn.send({ kind: 'HEARTBEAT_PONG', timestamp: msg.timestamp } satisfies PeerWireMessage);
            }
          });

          conn.on('close', () => {
            setConnectedClientPeerId(null);
            setStatus('waiting');
          });

          conn.on('error', (err) => {
            setErrorMessage(`Gangguan kanal data P2P: ${err.message}`);
          });
        });

        peer.on('disconnected', () => {
          setStatus('disconnected');
        });

        peer.on('error', (err) => {
          if (err.type === 'unavailable-id') {
            const nextCode = generateRoomCode();
            setRoomCode(nextCode);
            setErrorMessage('Kode ruang bertabrakan, membuat Room ID baru...');
            window.setTimeout(() => startHost(nextCode), 350);
            return;
          }
          setStatus('error');
          setErrorMessage(
            navigator.onLine
              ? `Koneksi signaling PeerJS gagal (${err.type || err.message}). Periksa jaringan atau gunakan Mode Uji Mandiri.`
              : 'Perangkat sedang offline tanpa akses signaling WebRTC. Gunakan Mode Uji Mandiri untuk audit lokal.'
          );
        });
      } catch (err) {
        setStatus('error');
        setErrorMessage(err instanceof Error ? err.message : 'Gagal menginisialisasi PeerJS.');
      }
    },
    [cleanup, roomCode]
  );

  const regenerateRoom = useCallback(() => {
    const nextCode = generateRoomCode();
    setRoomCode(nextCode);
    startHost(nextCode);
  }, [startHost]);

  const sendCommand = useCallback((command: MasterCommand): boolean => {
    const conn = connRef.current;
    if (!conn || !conn.open) return false;
    try {
      conn.send({ kind: 'MASTER_COMMAND', command } satisfies PeerWireMessage);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    return () => cleanup();
  }, [cleanup]);

  return {
    roomCode,
    qrPayload: `MOBILEDCS://PAIR/${roomCode}`,
    status,
    errorMessage,
    connectedClientPeerId,
    startHost,
    regenerateRoom,
    sendCommand,
    cleanup,
  };
}

export function useClientPeer(onMasterCommand: (command: MasterCommand) => void) {
  const [status, setStatus] = useState<PeerConnectionState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [targetCode, setTargetCode] = useState<string>('');
  const [clientPeerId, setClientPeerId] = useState<string>('');

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const onCmdRef = useRef(onMasterCommand);
  onCmdRef.current = onMasterCommand;

  const disconnect = useCallback(() => {
    try {
      connRef.current?.close();
    } catch {
      // ignore
    }
    connRef.current = null;
    try {
      peerRef.current?.destroy();
    } catch {
      // ignore
    }
    peerRef.current = null;
    setStatus('idle');
    setClientPeerId('');
  }, []);

  const connectToMaster = useCallback(
    (rawCode: string) => {
      const code = extractRoomCodeFromScan(rawCode);
      if (code.length !== 6) {
        setStatus('error');
        setErrorMessage('Kode pairing harus terdiri dari 6 karakter alfanumerik.');
        return;
      }

      disconnect();
      setTargetCode(code);
      setStatus('connecting');
      setErrorMessage(null);

      try {
        const peer = new Peer({
          debug: 0,
          config: {
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' },
            ],
          },
        });
        peerRef.current = peer;

        peer.on('open', (myId) => {
          setClientPeerId(myId);
          const conn = peer.connect(`${PEER_PREFIX}${code}`, {
            reliable: true,
          });
          connRef.current = conn;

          const connectTimeout = window.setTimeout(() => {
            if (!conn.open) {
              setStatus('error');
              setErrorMessage(
                `Waktu sambung ke Master (${code}) habis. Pastikan Mode Master aktif dan jaringan mengizinkan WebRTC.`
              );
            }
          }, 12000);

          conn.on('open', () => {
            window.clearTimeout(connectTimeout);
            setStatus('connected');
            setErrorMessage(null);
          });

          conn.on('data', (raw) => {
            const msg = raw as PeerWireMessage;
            if (msg && msg.kind === 'MASTER_COMMAND') {
              onCmdRef.current(msg.command);
            }
          });

          conn.on('close', () => {
            window.clearTimeout(connectTimeout);
            setStatus('disconnected');
          });

          conn.on('error', (err) => {
            window.clearTimeout(connectTimeout);
            setStatus('error');
            setErrorMessage(`Koneksi P2P terputus: ${err.message}`);
          });
        });

        peer.on('error', (err) => {
          setStatus('error');
          setErrorMessage(
            err.type === 'peer-unavailable'
              ? `Room ID "${code}" tidak ditemukan atau Master belum aktif.`
              : `Gagal menyambungkan PeerJS (${err.type || err.message}).`
          );
        });
      } catch (err) {
        setStatus('error');
        setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat peer client.');
      }
    },
    [disconnect]
  );

  const syncPayload = useCallback((payload: ClientAuditPayload): boolean => {
    const conn = connRef.current;
    if (!conn || !conn.open) return false;
    try {
      conn.send({ kind: 'CLIENT_AUDIT_SYNC', payload } satisfies PeerWireMessage);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    return () => disconnect();
  }, [disconnect]);

  return {
    status,
    errorMessage,
    targetCode,
    clientPeerId,
    connectToMaster,
    syncPayload,
    disconnect,
  };
}
