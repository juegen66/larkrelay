export type UrlVerificationPayload = {
  type: "url_verification";
  challenge: string;
  token: string;
};

export type FeishuEventHeader = {
  event_id?: string;
  event_type?: string;
  token?: string;
  create_time?: string;
  tenant_key?: string;
  app_id?: string;
};

export type FeishuMessage = {
  chat_id: string;
  chat_type: "group" | "p2p";
  content: string;
  message_id: string;
  message_type: string;
  mentions?: Array<{
    mentioned_type?: string;
    name?: string;
  }>;
};

export type FeishuMessageReceiveEvent = {
  message: FeishuMessage;
  sender: {
    sender_type: "user" | "app";
  };
};

export type FeishuEventPayload = {
  schema?: string;
  header?: FeishuEventHeader;
  event?: FeishuMessageReceiveEvent | Record<string, unknown>;
  type?: string;
  challenge?: string;
  token?: string;
};
