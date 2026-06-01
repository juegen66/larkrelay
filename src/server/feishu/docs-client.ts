import { getFeishuUserAccessToken } from "./oauth";

const FEISHU_BASE = "https://open.feishu.cn/open-apis";
const DEFAULT_PAGE_SIZE = 10;
const MAX_CONTENT_LENGTH = 12000;

type FeishuApiResponse<T = unknown> = {
  code: number;
  msg: string;
  data?: T;
};

type SearchResponse = {
  has_more?: boolean;
  page_token?: string;
  docs_entities?: FeishuDocSearchResult[];
};

type FeishuDocSearchResult = {
  docs_token?: string;
  obj_token?: string;
  title?: string;
  url?: string;
  docs_type?: string;
  owner_id?: string;
  latest_modify_time?: string;
};

type CreateDocumentResponse = {
  document?: {
    document_id?: string;
    revision_id?: number;
    title?: string;
  };
};

type RawContentResponse = {
  content?: string;
};

type BlockChildrenResponse = {
  items?: Array<{
    block_id?: string;
    block_type?: number;
    text?: unknown;
    parent_id?: string;
    children?: string[];
  }>;
};

function truncateContent(content: string) {
  if (content.length <= MAX_CONTENT_LENGTH) {
    return content;
  }

  return `${content.slice(0, MAX_CONTENT_LENGTH)}\n\n[内容过长，已截断]`;
}

async function feishuUserRequest<T>(
  clerkId: string,
  path: string,
  init?: RequestInit,
) {
  const accessToken = await getFeishuUserAccessToken(clerkId);
  const response = await fetch(`${FEISHU_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=utf-8",
      ...init?.headers,
    },
  });
  const data = (await response.json()) as FeishuApiResponse<T>;

  if (data.code !== 0) {
    throw new Error(data.msg || `Feishu API failed with code ${data.code}`);
  }

  return data.data as T;
}

export async function searchFeishuDocs(input: {
  clerkId: string;
  query: string;
  pageSize?: number;
  pageToken?: string;
}) {
  const data = await feishuUserRequest<SearchResponse>(
    input.clerkId,
    "/suite/docs-api/search/object",
    {
      method: "POST",
      body: JSON.stringify({
        search_key: input.query,
        count: Math.min(Math.max(input.pageSize ?? DEFAULT_PAGE_SIZE, 1), 20),
        offset: 0,
        docs_types: ["doc", "docx"],
        ...(input.pageToken ? { page_token: input.pageToken } : {}),
      }),
    },
  );

  return {
    hasMore: data.has_more ?? false,
    nextPageToken: data.page_token ?? null,
    documents: (data.docs_entities ?? []).map((item) => ({
      documentId: item.docs_token ?? item.obj_token ?? "",
      title: item.title ?? "未命名文档",
      type: item.docs_type ?? "unknown",
      url: item.url ?? null,
      ownerId: item.owner_id ?? null,
      latestModifyTime: item.latest_modify_time ?? null,
    })),
  };
}

export async function getFeishuDocContent(input: {
  clerkId: string;
  documentId: string;
}) {
  const data = await feishuUserRequest<RawContentResponse>(
    input.clerkId,
    `/docx/v1/documents/${encodeURIComponent(input.documentId)}/raw_content`,
  );

  return {
    documentId: input.documentId,
    content: truncateContent(data.content ?? ""),
  };
}

export async function createFeishuDoc(input: {
  clerkId: string;
  title: string;
  folderToken?: string;
}) {
  const searchParams = new URLSearchParams();
  if (input.folderToken) {
    searchParams.set("folder_token", input.folderToken);
  }

  const suffix = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
  const data = await feishuUserRequest<CreateDocumentResponse>(
    input.clerkId,
    `/docx/v1/documents${suffix}`,
    {
      method: "POST",
      body: JSON.stringify({ title: input.title }),
    },
  );

  const documentId = data.document?.document_id;
  if (!documentId) {
    throw new Error("Feishu create document response missing document id");
  }

  return {
    documentId,
    title: data.document?.title ?? input.title,
    revisionId: data.document?.revision_id ?? null,
  };
}

async function getRootBlockId(input: { clerkId: string; documentId: string }) {
  const data = await feishuUserRequest<BlockChildrenResponse>(
    input.clerkId,
    `/docx/v1/documents/${encodeURIComponent(input.documentId)}/blocks`,
  );

  return data.items?.[0]?.block_id ?? input.documentId;
}

function textToBlocks(content: string) {
  return content
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((paragraph) => ({
      block_type: 2,
      text: {
        elements: [
          {
            text_run: {
              content: paragraph,
              text_element_style: {},
            },
          },
        ],
        style: {},
      },
    }));
}

export async function appendFeishuDocContent(input: {
  clerkId: string;
  documentId: string;
  content: string;
}) {
  const blocks = textToBlocks(input.content);
  if (blocks.length === 0) {
    throw new Error("追加内容不能为空");
  }

  const rootBlockId = await getRootBlockId(input);
  const data = await feishuUserRequest<BlockChildrenResponse>(
    input.clerkId,
    `/docx/v1/documents/${encodeURIComponent(
      input.documentId,
    )}/blocks/${encodeURIComponent(rootBlockId)}/children`,
    {
      method: "POST",
      body: JSON.stringify({
        children: blocks,
        index: -1,
      }),
    },
  );

  return {
    documentId: input.documentId,
    insertedBlocks: data.items?.length ?? blocks.length,
  };
}
