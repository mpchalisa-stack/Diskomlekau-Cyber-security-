import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection } from 'peerjs';
import type { ClientAuditPayload, MasterCommand, PeerWireMessage } from '../types/audit';

const PEER_PREFIX = 'DCS-';

const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  },
};

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function extractRoomCode(decodedText: string): string {
  const raw = decodedText.trim();
  if (!raw) return '';

  // 1. Check URL ?room=... query parameter
  if (/^https?:\/\//i.test(raw) || raw.includes('?room=') || raw.includes('&room=')) {
    try {
      const urlObj = /^https?:\/\//i.test(raw)
        ? new URL(raw)
        : new URL(raw, 'https://mobiledcs.local');
      const roomParam = urlObj.searchParams.get('room');
      if (roomParam) {
        return extractRoomCode(roomParam);
      }
    } catch {
      const qMatch = raw.match(/[?&]room=([A-Za-z0-9_-]+)/i);
      if (qMatch) {
        return extractRoomCode(qMatch[1]);
      }
    }
  }

  const upper = raw.toUpperCase();

  // 2. Check custom URI mobiledcs://pair/XXXXXX
  const uriMatch = upper.match(/MOBILEDCS:\/\/PAIR\/([A-Z0-9_-]+)/);
  if (uriMatch) {
    return extractRoomCode(uriMatch[1]);
  }

  // 3. Strip DCS- / DCS_ prefix if present
  const dcsPrefixMatch = upper.match(/^DCS[-_]?([A-Z0-9]{6})$/);
  if (dcsPrefixMatch) {
    return dcsPrefixMatch[1];
  }

  // 4. Exact 6-char alphanumeric or token inside text
  const stripped = upper.replace(/^DCS[-_]/, '').replace(/[^A-Z0-9]/g, '');
  if (stripped.length === 6) {
    return stripped;
  }

  const tokenMatch = upper.match(/\b(?:DCS[-_])?([A-Z0-9]{6})\b/);
  if (tokenMatch) {
    return tokenMatch[1];
  }

  return stripped.slice(0, 6);
}

export const extractRoomCodeFromScan = extractRoomCode;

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
  const intentionalStopRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const activeCodeRef = useRef(roomCode);
  activeCodeRef.current = roomCode;

  const onPayloadRef = useRef(onClientPayload);
  onPayloadRef.current = onClientPayload;

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const destroyPeerOnly = useCallback(() => {
    clearReconnectTimer();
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
  }, [clearReconnectTimer]);

  const cleanup = useCallback(() => {
    intentionalStopRef.current = true;
    destroyPeerOnly();
    setStatus('idle');
    setErrorMessage(null);
  }, [destroyPeerOnly]);

  const startHost = useCallback(
    (codeOverride?: string) => {
      intentionalStopRef.current = false;
      destroyPeerOnly();
      const targetCode = codeOverride || activeCodeRef.current;
      activeCodeRef.current = targetCode;
      setStatus('initializing');
      setErrorMessage(null);

      const scheduleAutoReconnect = (delayMs = 2500) => {
        if (intentionalStopRef.current) return;
        clearReconnectTimer();
        reconnectTimerRef.current = window.setTimeout(() => {
          if (intentionalStopRef.current) return;
          const currentPeer = peerRef.current;
          if (currentPeer && !currentPeer.destroyed && currentPeer.disconnected) {
            try {
              setStatus('initializing');
              currentPeer.reconnect();
              return;
            } catch {
              // fall through to fresh startHost
            }
          }
          startHost(activeCodeRef.current);
        }, delayMs);
      };

      try {
        const peer = new Peer(`${PEER_PREFIX}${targetCode}`, PEER_CONFIG);
        peerRef.current = peer;

        peer.on('open', () => {
          clearReconnectTimer();
          setErrorMessage(null);
          setStatus(connRef.current?.open ? 'connected' : 'waiting');
        });

        peer.on('connection', (conn) => {
          if (connRef.current && connRef.current.open && connRef.current !== conn) {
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
            if (!intentionalStopRef.current) {
              setStatus(peer.disconnected ? 'disconnected' : 'waiting');
            }
          });

          conn.on('error', (err) => {
            setErrorMessage(`Gangguan kanal data P2P: ${err.message}`);
          });
        });

        peer.on('disconnected', () => {
          if (intentionalStopRef.current) return;
          setStatus('disconnected');
          setErrorMessage('Koneksi signaling PeerJS terputus, mencoba menghubungkan ulang...');
          scheduleAutoReconnect(1500);
        });

        peer.on('close', () => {
          if (intentionalStopRef.current) return;
          setStatus('disconnected');
        });

        peer.on('error', (err) => {
          if (intentionalStopRef.current) return;
          if (err.type === 'unavailable-id') {
            const nextCode = generateRoomCode();
            setRoomCode(nextCode);
            activeCodeRef.current = nextCode;
            setErrorMessage('Kode ruang sedang dipakai sesi lain, membuat Room ID baru...');
            window.setTimeout(() => startHost(nextCode), 350);
            return;
          }
          setStatus('error');
          setErrorMessage(
            navigator.onLine
              ? `Gangguan signaling PeerJS (${err.type || err.message}). Mencoba sambung ulang otomatis...`
              : 'Perangkat sedang offline tanpa akses signaling WebRTC. Sambung ulang saat internet tersedia atau gunakan Mode Uji Mandiri.'
          );
          scheduleAutoReconnect(3500);
        });
      } catch (err) {
        setStatus('error');
        setErrorMessage(err instanceof Error ? err.message : 'Gagal menginisialisasi PeerJS.');
        scheduleAutoReconnect(3500);
      }
    },
    [clearReconnectTimer, destroyPeerOnly]
  );

  const reconnectSignaling = useCallback(() => {
    const currentPeer = peerRef.current;
    if (currentPeer && !currentPeer.destroyed && currentPeer.disconnected) {
      setStatus('initializing');
      setErrorMessage(null);
      try {
        currentPeer.reconnect();
        return;
      } catch {
        // fallback to full restart
      }
    }
    startHost(activeCodeRef.current);
  }, [startHost]);

  const regenerateRoom = useCallback(() => {
    const nextCode = generateRoomCode();
    setRoomCode(nextCode);
    activeCodeRef.current = nextCode;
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

  const [origin, setOrigin] = useState<string>('');

  useEffect(() => {
    setOrigin(window.location.origin);
    const handleOnline = () => {
      if (!intentionalStopRef.current && peerRef.current && (peerRef.current.disconnected || peerRef.current.destroyed)) {
        reconnectSignaling();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      cleanup();
    };
  }, [cleanup, reconnectSignaling]);

  const qrPayload = origin ? `${origin}/?room=${roomCode}` : `/?room=${roomCode}`;

  return {
    roomCode,
    qrPayload,
    status,
    errorMessage,
    connectedClientPeerId,
    startHost,
    reconnectSignaling,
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
      const code = extractRoomCode(rawCode);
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
        const peer = new Peer(PEER_CONFIG);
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
                `Waktu sambung ke Master (${code}) habis. Pastikan indikator Master menunjukkan SIGNALING AKTIF.`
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

        peer.on('disconnected', () => {
          if (!peer.destroyed) {
            try {
              peer.reconnect();
            } catch {
              // ignore
            }
          }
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
