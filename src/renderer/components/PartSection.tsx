import { useState } from 'react'
import { Typography, Button, Input, Modal, message, Popconfirm, Checkbox, theme, Tooltip } from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, HolderOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons'
import { submitOnEnter } from '../utils'
import { AutoFocusInput } from './AutoFocusInput'
import ProblemList from './ProblemList'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

interface Props {
  part: PartItem & { problems: ProblemItem[]; totalProblems: number; completedProblems: number }
  onRefresh: () => void
  onAddProblem: () => void
  selected?: boolean
  highlighted?: boolean
  domRef?: (el: HTMLDivElement | null) => void
  highlightedProblemId?: number | null
  onHighlightDone?: () => void
  highlightKey?: number
  onSelect?: (partId: number, partTitle: string) => void
  selectMode?: boolean
  partSelected?: boolean
  selectedProblemIds?: Set<number>
  onTogglePart?: (partId: number) => void
  onToggleProblem?: (problemId: number) => void
  index?: number
  total?: number
  onMoveUp?: (partId: number) => void
  onMoveDown?: (partId: number) => void
  forceExpand?: boolean
}

export default function PartSection({ part, onRefresh, onAddProblem, selected, highlighted, domRef, highlightedProblemId, onHighlightDone, highlightKey, onSelect, selectMode, partSelected, selectedProblemIds, onTogglePart, onToggleProblem, index, total, onMoveUp, onMoveDown, forceExpand }: Props): JSX.Element {
  const { token } = theme.useToken()
  const [collapsed, setCollapsed] = useState(false)
  const effectiveCollapsed = forceExpand ? false : collapsed
  const rate = part.totalProblems > 0
    ? Math.round((part.completedProblems / part.totalProblems) * 100) : 0

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: part.id, disabled: !!selectMode })

  const handleRename = () => {
    let newTitle = part.title
    Modal.confirm({
      title: '重命名 Part',
      autoFocusButton: null,
      content: (
        <AutoFocusInput
          defaultValue={part.title}
          onChange={e => { newTitle = e.target.value }}
          onKeyDown={submitOnEnter}
        />
      ),
      onOk: async () => {
        if (!newTitle.trim()) {
          message.warning('名称不能为空')
          return false
        }
        await window.api.part.rename({ id: part.id, title: newTitle.trim() })
        message.success('Part 已重命名')
        onRefresh()
      }
    })
  }

  const handleDelete = async () => {
    await window.api.part.delete({ id: part.id })
    message.success('Part 已删除')
    onRefresh()
  }

  return (
    <div
      ref={el => { domRef?.(el); setNodeRef(el) }}
      id={`part-${part.id}`}
      onClick={(e) => {
        e.stopPropagation()
        if ((e.target as HTMLElement).closest('.row-handle')) return
        if (!selectMode) onSelect?.(part.id, part.title)
      }}
      style={{
        marginBottom: 16,
        border: `2px solid ${selected ? token.colorPrimary : token.colorBorderSecondary}`,
        borderRadius: 8,
        padding: 12,
        background: highlighted ? token.colorPrimaryBg : undefined,
        cursor: 'pointer',
        transition: ['border-color 0.2s, background 0.2s', transition].filter(Boolean).join(', '),
        transform: CSS.Transform.toString(transform),
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 10 : undefined,
        position: 'relative'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        {selectMode && (
          <Checkbox
            checked={partSelected}
            onChange={() => onTogglePart?.(part.id)}
            className={selectMode ? 'select-mode' : ''}
            style={{ marginRight: 8 }}
          />
        )}
        {!selectMode && (
          <span
            {...attributes}
            {...listeners}
            className="row-handle"
            style={{ cursor: 'grab', display: 'inline-flex', marginRight: 8, color: token.colorTextTertiary }}
          >
            <HolderOutlined />
          </span>
        )}
        <div
          style={{ cursor: 'pointer', userSelect: 'none', flex: 1 }}
          onClick={() => setCollapsed(!collapsed)}
        >
          <Typography.Title level={5} style={{ margin: 0 }}>
            {effectiveCollapsed ? '▶' : '▼'} {part.title}
          </Typography.Title>
          {part.totalProblems > 0 && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              已完成 {part.completedProblems}/{part.totalProblems} ({rate}%)
            </Typography.Text>
          )}
        </div>
        <div>
          {!selectMode && (
            <>
              <Tooltip title="上移">
                <Button type="text" size="small" icon={<ArrowUpOutlined />} disabled={index === 0} onClick={() => onMoveUp?.(part.id)} />
              </Tooltip>
              <Tooltip title="下移">
                <Button type="text" size="small" icon={<ArrowDownOutlined />} disabled={index === (total ?? 1) - 1} onClick={() => onMoveDown?.(part.id)} />
              </Tooltip>
            </>
          )}
          <Button type="text" size="small" icon={<PlusOutlined />} onClick={onAddProblem}>添加题目</Button>
          <Button type="text" size="small" icon={<EditOutlined />} onClick={handleRename} />
          <Popconfirm title="确认删除此 Part？内部的题目也将被删除" onConfirm={handleDelete}>
            <Button type="text" size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </div>
      </div>
      {!effectiveCollapsed && (
        <ProblemList problems={part.problems} onRefresh={onRefresh} highlightedId={highlightedProblemId} onHighlightDone={onHighlightDone} highlightKey={highlightKey} selectMode={selectMode} selectedIds={selectedProblemIds} onToggleSelect={onToggleProblem} />
      )}
    </div>
  )
}
