// src/hooks/useClaudeConnector.js — the drafts Claude sessions left, and the
// Macs that are connected. Both are the signed-in person's own documents.
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from './useTasks';
import { subscribeToActivityDrafts, subscribeToConnectorDevices } from '../services/firebase';
import { sortDrafts, subscribeWithRetry } from '../services/claudeConnector';

export function useActivityDrafts() {
  const { userId } = useAuth();
  const [drafts, setDrafts] = useState([]);
  useEffect(() => {
    if (!userId) return undefined;
    return subscribeWithRetry((onData, onError) => subscribeToActivityDrafts(userId, onData, onError), setDrafts);
  }, [userId]);
  return useMemo(() => sortDrafts(drafts), [drafts]);
}

export function useConnectorDevices() {
  const { userId } = useAuth();
  const [devices, setDevices] = useState(null); // null = not answered yet
  useEffect(() => {
    if (!userId) return undefined;
    return subscribeWithRetry((onData, onError) => subscribeToConnectorDevices(userId, onData, onError), setDevices);
  }, [userId]);
  return devices;
}
