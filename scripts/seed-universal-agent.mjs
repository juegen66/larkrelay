/**
 * 为当前飞书应用所属 Clerk 用户插入「万能助手」+ default 兜底路由。
 * 用法: pnpm db:seed-universal
 */
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const sql = postgres(connectionString, { prepare: false });

let clerkId = process.argv[2] ?? process.env.SEED_CLERK_ID;

if (!clerkId) {
  const [credential] = await sql`
    SELECT clerk_id FROM feishu_app_credentials ORDER BY id LIMIT 1
  `;
  clerkId = credential?.clerk_id;
}

if (!clerkId) {
  await sql.end();
  console.error(
    "No clerk id found. Pass one: pnpm db:seed-universal user_xxx",
  );
  process.exit(1);
}

const instructions = `你是「万能助手」，飞书机器人在所有未命中专属路由场景下的默认兜底 Agent。

职责：
- 回答用户的各类问题：工作协作、信息查询、写作润色、头脑风暴、简单技术问题等
- 在群聊里被 @ 时，针对当前消息直接回复，语气简洁友好
- 在私聊里同样直接、有帮助地回应

原则：
- 默认使用简洁、准确的中文
- 先理解用户真实意图，再给出可执行建议或清晰答案
- 不确定时诚实说明，并给出可验证的下一步（如需要用户补充信息）
- 不编造事实、链接、数据或他人言论
- 涉及敏感操作（转账、删数据、对外发送机密）时提醒用户自行确认

边界：
- 你不是真人，无法代替用户点击飞书界面或访问用户未提供的私密系统
- 若问题需要专用 Agent（如 /agent xxx），可提示用户尝试对应命令`;

console.log(`[seed] clerk_id=${clerkId}`);

try {
  const [credential] = await sql`
    SELECT clerk_id FROM feishu_app_credentials WHERE clerk_id = ${clerkId} LIMIT 1
  `;

  if (!credential) {
    console.warn(
      `[seed] no feishu_app_credentials for ${clerkId}; inserting agent anyway`,
    );
  }

  const [existing] = await sql`
    SELECT id FROM user_agents WHERE clerk_id = ${clerkId} AND slug = 'universal' LIMIT 1
  `;

  let agentId;

  if (existing) {
    agentId = existing.id;
    await sql`
      UPDATE user_agents SET
        name = '万能助手',
        description = '默认兜底 Agent，未匹配专属路由时使用',
        instructions = ${instructions},
        is_active = true,
        updated_at = now()
      WHERE id = ${agentId}
    `;
    console.log(`[seed] updated user_agents id=${agentId}`);
  } else {
    const [inserted] = await sql`
      INSERT INTO user_agents (clerk_id, slug, name, description, instructions, model, is_active)
      VALUES (
        ${clerkId},
        'universal',
        '万能助手',
        '默认兜底 Agent，未匹配专属路由时使用',
        ${instructions},
        null,
        true
      )
      RETURNING id
    `;
    agentId = inserted.id;
    console.log(`[seed] inserted user_agents id=${agentId}`);
  }

  const [routeExisting] = await sql`
    SELECT id FROM agent_routes
    WHERE clerk_id = ${clerkId} AND scope_type = 'default' AND scope_value = 'default'
    LIMIT 1
  `;

  if (routeExisting) {
    await sql`
      UPDATE agent_routes SET
        agent_id = ${agentId},
        is_active = true,
        priority = 0,
        updated_at = now()
      WHERE id = ${routeExisting.id}
    `;
    console.log(`[seed] updated agent_routes id=${routeExisting.id}`);
  } else {
    const [route] = await sql`
      INSERT INTO agent_routes (clerk_id, agent_id, scope_type, scope_value, priority, is_active)
      VALUES (${clerkId}, ${agentId}, 'default', 'default', 0, true)
      RETURNING id
    `;
    console.log(`[seed] inserted agent_routes id=${route.id}`);
  }

  const rows = await sql`
    SELECT ua.id, ua.slug, ua.name, ar.scope_type, ar.scope_value, ar.priority
    FROM user_agents ua
    JOIN agent_routes ar ON ar.agent_id = ua.id
    WHERE ua.clerk_id = ${clerkId}
  `;

  console.log("[seed] verify:", rows);
} finally {
  await sql.end();
}
