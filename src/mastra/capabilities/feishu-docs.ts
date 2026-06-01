import { createTool } from "@mastra/core/tools";
import type { RequestContext } from "@mastra/core/request-context";
import { z } from "zod";

import {
  appendFeishuDocContent,
  createFeishuDoc,
  getFeishuDocContent,
  searchFeishuDocs,
} from "@/server/feishu/docs-client";

type CapabilityRequestContext = {
  clerkId: string;
};

function getClerkId(context: {
  requestContext?: RequestContext<CapabilityRequestContext>;
}) {
  const clerkId = context.requestContext?.get("clerkId");
  if (typeof clerkId !== "string" || !clerkId) {
    throw new Error("Agent request context missing clerkId");
  }

  return clerkId;
}

export function createFeishuDocsTools() {
  return {
    searchFeishuDocs: createTool<
      "searchFeishuDocs",
      z.ZodObject<{
        query: z.ZodString;
        pageSize: z.ZodOptional<z.ZodNumber>;
        pageToken: z.ZodOptional<z.ZodString>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "searchFeishuDocs",
      description:
        "搜索当前用户有权限访问的飞书文档。用于根据标题、关键词或用户意图查找需要读取或写入的文档。首次搜索只需传 query；只有上一页返回 hasMore 为 true 且带有 nextPageToken 时，才用该 token 继续翻页。",
      inputSchema: z.object({
        query: z.string().min(1).describe("搜索关键词或文档标题线索"),
        pageSize: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("返回条数，默认 10。首次搜索可不传。"),
        pageToken: z
          .string()
          .optional()
          .describe(
            "仅用于继续翻页：传入上一次搜索结果中的 nextPageToken。首次搜索不要传此字段，也不要留空。",
          ),
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        searchFeishuDocs({
          clerkId: getClerkId(context),
          query: input.query,
          pageSize: input.pageSize,
          pageToken: input.pageToken,
        }),
    }),
    getFeishuDocContent: createTool<
      "getFeishuDocContent",
      z.ZodObject<{ documentId: z.ZodString }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "getFeishuDocContent",
      description:
        "读取指定飞书文档的纯文本内容。documentId 通常来自搜索结果、文档链接中的 token 或创建文档结果。",
      inputSchema: z.object({
        documentId: z.string().min(1).describe("飞书 docx 文档 ID/token"),
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        getFeishuDocContent({
          clerkId: getClerkId(context),
          documentId: input.documentId,
        }),
    }),
    createFeishuDoc: createTool<
      "createFeishuDoc",
      z.ZodObject<{
        title: z.ZodString;
        folderToken: z.ZodOptional<z.ZodString>;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "createFeishuDoc",
      description:
        "创建一篇新的飞书文档。仅在用户明确要新建文档、纪要或记录时使用。",
      inputSchema: z.object({
        title: z.string().min(1).max(200).describe("新文档标题"),
        folderToken: z
          .string()
          .optional()
          .describe("可选的目标文件夹 token，不传则由飞书使用默认位置"),
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        createFeishuDoc({
          clerkId: getClerkId(context),
          title: input.title,
          folderToken: input.folderToken,
        }),
    }),
    appendFeishuDocContent: createTool<
      "appendFeishuDocContent",
      z.ZodObject<{
        documentId: z.ZodString;
        content: z.ZodString;
      }>,
      undefined,
      undefined,
      undefined,
      CapabilityRequestContext
    >({
      id: "appendFeishuDocContent",
      description:
        "向已有飞书文档末尾追加纯文本段落。不要用它删除、覆盖或重写已有内容。",
      inputSchema: z.object({
        documentId: z.string().min(1).describe("飞书 docx 文档 ID/token"),
        content: z.string().min(1).max(12000).describe("要追加的纯文本内容"),
      }),
      requestContextSchema: z.object({ clerkId: z.string().min(1) }),
      execute: async (input, context) =>
        appendFeishuDocContent({
          clerkId: getClerkId(context),
          documentId: input.documentId,
          content: input.content,
        }),
    }),
  };
}
