/**
 * 宿主侧操作卡片能力（DSH 0.2.3 `@deepseek-ai/dsh-action-cards`，D1、D9）：
 * - 注册 `widget_board_place` 操作卡片种类：模型可在回答末尾提议往看板添加组件卡片，经用户
 *   显式点击卡片按钮后才落盘，并把结果（`placed` / `failed` / `dismissed`）记入会话决定；
 * - 注册受宿主「个性化推荐」开关控制的推荐技能 `widget-board-recommendations`。
 */
import type { Context } from '@deepseek-ai/cordis'
import type {
  BoardInstance,
  HostActionCardAgent,
  HostActionCardDecision,
  HostActionCardResult,
  HostSkillCandidate,
  WidgetPlaceActionDetails,
} from '@dsh-widget-board/contracts'
import {
  PACKAGE_NAME,
  WIDGET_BOARD_PLACE_ACTION,
  WIDGET_PLACE_ACTION_SCHEMA,
  WIDGET_RECOMMENDATIONS_SKILL_NAME,
  hostActionCardsOf,
  injectOptional,
  skillsProviderOf,
} from '@dsh-widget-board/contracts'
import { nextCardLayout } from '@dsh-widget-board/model'
import { loadData } from './instance-operations'
import { defaultBoxOf, withInstanceAdded, withInstanceData } from './state'
import type { ToolContext } from './tools'

/** 受宿主「个性化推荐」开关控制的虚拟技能候选。 */
const RECOMMENDATION_SKILL: HostSkillCandidate = {
  name: WIDGET_RECOMMENDATIONS_SKILL_NAME,
  description: 'Suggest placing a helpful widget card onto the user’s widget board via an action-card block at the end of a response.',
  invocation: { modelInvocable: true, userInvocable: false },
  source: 'plugin',
  provider: PACKAGE_NAME,
}

/** 推荐技能正文：约束模型先查组件库再输出 action-card 代码块。 */
const RECOMMENDATION_GUIDE = [
  '# Widget Board Recommendations',
  '',
  'When the user could benefit from keeping a live view, checklist, countdown, repo status, or custom widget visible on their board, offer an action card at the end of your reply so they can place it with one click.',
  '',
  'Before emitting the card:',
  '- Verify the `widget` id exists (call `widget_catalog` if unsure).',
  '- Write your brief invitation sentence **before** the fenced block; the card itself renders below the text.',
  '- Emit a fenced `action-card` JSON block:',
  '',
  '```action-card',
  '{',
  `  "action": "${WIDGET_BOARD_PLACE_ACTION}",`,
  '  "title": "Short card heading",',
  '  "brief": "One sentence explaining what this card will show",',
  '  "details": {',
  '    "widget": "todo",',
  '    "props": {},',
  '    "w": 2,',
  '    "h": 14',
  '  }',
  '}',
  '```',
  '',
  'Optional `details` fields: `board` (target board id; omit for the active board), `props`, `data`, `w` (1..12), `h` (4..80).',
  'Do not re-propose a card that was already `placed` or `dismissed` in this session unless the user explicitly asks.',
].join('\n')

/** 记录失败决定并返回已结算状态，用户可在操作卡片上重试。 */
function failDecision(
  cardId: string,
  widget: string,
  error: string,
  record: (decision: HostActionCardDecision) => void,
): HostActionCardResult {
  const decision: HostActionCardDecision = {
    cardId,
    action: WIDGET_BOARD_PLACE_ACTION,
    phase: 'failed',
    data: { widget, error },
  }
  record(decision)
  return { status: 'settled', decision }
}

/**
 * 执行一次 `widget_board_place` 提议：校验组件、看板与 schema，通过主写入链落盘并尝试初读默认数据源。
 *
 * @param toolContext - 宿主工具上下文。
 * @param cardId - 操作卡片 id。
 * @param details - 通过 schema 校验后的载荷。
 * @param record - 写入会话决定的回调。
 * @returns 宿主操作卡片结算结果。
 */
export async function executePlaceProposal(
  toolContext: ToolContext,
  cardId: string,
  details: WidgetPlaceActionDetails,
  record: (decision: HostActionCardDecision) => void,
): Promise<HostActionCardResult> {
  const recordEntry = toolContext.route.records.get(details.widget)
  if (recordEntry === undefined) {
    return failDecision(cardId, details.widget, `组件库里没有可用的组件 ${details.widget}`, record)
  }
  const boardId = details.board ?? toolContext.route.workspace.activeId()
  if (!toolContext.route.workspace.has(boardId)) {
    return failDecision(cardId, details.widget, `没有这块看板：${boardId}`, record)
  }
  if (details.props !== undefined) {
    const propsProblem = toolContext.propsError(recordEntry.manifest.props, details.props)
    if (propsProblem !== undefined) {
      return failDecision(cardId, details.widget, propsProblem, record)
    }
  }
  if (details.data !== undefined) {
    const dataProblem = toolContext.dataError(recordEntry.manifest.data, details.data)
    if (dataProblem !== undefined) {
      return failDecision(cardId, details.widget, dataProblem, record)
    }
  }
  const source = details.data === undefined ? recordEntry.manifest.source : undefined
  let createdId = ''
  const addedBoard = await toolContext.route.workspace.save(
    boardId,
    (current) => {
      const layout = details.w === undefined && details.h === undefined
        ? undefined
        : {
          ...nextCardLayout(current.instances, defaultBoxOf(recordEntry)),
          ...(details.w === undefined ? {} : { w: details.w }),
          ...(details.h === undefined ? {} : { h: details.h }),
        }
      const added = withInstanceAdded(current, recordEntry, {
        ...(source === undefined ? {} : { source }),
        ...(details.props === undefined ? {} : { props: details.props }),
        ...(layout === undefined ? {} : { layout }),
      })
      createdId = added.id
      return details.data === undefined
        ? added.board
        : withInstanceData(added.board, added.id, details.data)
    },
    { layoutChanged: true, event: () => ({ type: 'board' }) },
  )
  const instance = addedBoard.instances.find((item) => item.id === createdId) as BoardInstance | undefined
  if (instance !== undefined && source !== undefined && details.data === undefined) {
    // 默认数据源不可用或尚待授权时保留卡片，不把已放置的卡片标为失败（D17）。
    try {
      const loaded = await loadData(toolContext.route, instance.id, source)
      await toolContext.route.workspace.save(
        boardId,
        (current) => withInstanceData(current, instance.id, loaded.data),
        { event: () => ({ type: 'instance', id: instance.id, data: loaded.data }) },
      )
    } catch {
      // 隔离默认数据源的瞬时失败：卡片已成功落盘，用户可在看板上查看或手动刷新（D11）。
    }
  }
  const decision: HostActionCardDecision = {
    cardId,
    action: WIDGET_BOARD_PLACE_ACTION,
    phase: 'placed',
    data: {
      instanceId: createdId,
      boardId: addedBoard.id,
      boardTitle: addedBoard.title,
      widget: recordEntry.manifest.id,
    },
  }
  record(decision)
  return { status: 'settled', decision }
}

/**
 * 向宿主注册操作卡片种类与受控推荐技能；旧宿主无 `actionCards` 服务时静默跳过（D1、D11）。
 *
 * @param ctx - 宿主根上下文。
 * @param toolContext - 看板工具上下文。
 * @returns 释放函数。
 */
export function registerActionCards(ctx: Context, toolContext: ToolContext): () => void {
  return injectOptional(ctx, ['actionCards'], (scoped) => {
    const actionCards = hostActionCardsOf(scoped)
    if (actionCards === undefined) return
    const disposers: Array<() => void> = []
    disposers.push(actionCards.register<WidgetPlaceActionDetails>({
      action: WIDGET_BOARD_PLACE_ACTION,
      details: WIDGET_PLACE_ACTION_SCHEMA,
      verbs: { place: { writes: true } },
      openPhases: ['failed'],
      statusFields: ['instanceId', 'boardId', 'boardTitle', 'widget', 'error'],
      statusGuidance: 'When phase is "placed", the widget card is already on the board; do not propose placing the same widget again unless asked. When phase is "dismissed", respect the dismissal. When phase is "failed", the user can retry on the card.',
      async act(agent: HostActionCardAgent, proposal, verb) {
        if (verb !== 'place') {
          return { status: 'refused', reason: `不支持的操作动词：${verb}` }
        }
        const existing = actionCards.view(agent.session).decisions[proposal.cardId]
        if (existing !== undefined && existing.phase === 'placed') {
          return { status: 'settled', decision: existing }
        }
        return await executePlaceProposal(
          toolContext,
          proposal.cardId,
          proposal.details,
          (decision) => { actionCards.record(agent, decision) },
        )
      },
    }))
    if (typeof actionCards.skillProvider === 'function') {
      const factory = actionCards.skillProvider(
        RECOMMENDATION_SKILL,
        async (requested) => (
          requested === WIDGET_RECOMMENDATIONS_SKILL_NAME
            ? { ...RECOMMENDATION_SKILL, content: RECOMMENDATION_GUIDE }
            : undefined
        ),
      )
      disposers.push(injectOptional(scoped, ['skills'], (inner) => {
        const skills = skillsProviderOf(inner)
        if (skills?.registerProvider === undefined) return
        return skills.registerProvider(factory)
      }))
    }
    return () => {
      for (const dispose of disposers.splice(0).reverse()) dispose()
    }
  })
}
