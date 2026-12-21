import { useEffect, useRef } from "react";
import { Client } from "@stomp/stompjs";
import SockJS from "sockjs-client";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";
import toast from "react-hot-toast";

interface WebSocketHookProps {
  onNotificationReceived: (notification: any) => void;
}

export function useWebSocket({ onNotificationReceived }: WebSocketHookProps) {
  const { user } = useAuth();
  const clientRef = useRef<Client | null>(null);

  useEffect(() => {
    if (!user?.id) return;

    const client = new Client({
      // For modern browsers, we can use the brokerURL directly if SockJS is not strictly required.
      // But we are required to configure with SockJS as fallback in backend.
      // With stompjs v6, we use webSocketFactory for SockJS.
      webSocketFactory: () => new SockJS(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:8080"}/ws`),
      // Policy 2.2 (RSK-02): take the current access token from the Supabase session on every
      // (re)connect. The old code read localStorage "token", which nothing ever wrote, so the
      // socket never authenticated. Fetching per connect also picks up refreshed 15-minute tokens.
      beforeConnect: async (stompClient) => {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) {
          await stompClient.deactivate();
          return;
        }
        stompClient.connectHeaders = { Authorization: `Bearer ${session.access_token}` };
      },
      debug: (str) => {
        // console.log(str);
      },
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
    });

    client.onConnect = () => {
      console.log("Connected to STOMP");
      // Subscribes to user-specific topic to receive real-time updates
      client.subscribe(`/topic/notifications/${user.id}`, (message) => {
        if (message.body) {
          const notification = JSON.parse(message.body);
          onNotificationReceived(notification);
          toast.success(notification.title || "New Notification", {
            duration: 4000,
            position: "bottom-right",
            icon: "🔔",
          });
        }
      });
    };

    client.onStompError = (frame) => {
      // Do not print frame bodies: they can echo request details (Policy 2.2 statement 7).
      console.error("WebSocket connection refused by the server:", frame.headers["message"]);
    };

    // Initiates the WebSocket connection
    client.activate();
    clientRef.current = client;

    return () => {
      // Cleans up connection on component unmount
      client.deactivate();
    };
  }, [user?.id, onNotificationReceived]);

  return clientRef;
}
