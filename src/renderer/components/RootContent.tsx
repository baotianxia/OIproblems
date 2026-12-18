import { useEffect, useState, useCallback } from 'react'
import { Typography, Spin, Empty, Button, Modal, Input, message, Dropdown, Space, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { FolderOutlined, OrderedListOutlined, EditOutlined, ThunderboltOutlined, SelectOutlined, DeleteOutlined, CheckSquareOutlined, ArrowUpOutlined } from '@ant-design/icons'
import { submitOnEnter } from '../utils'
import { AutoFocusInput } from './AutoFocusInput'
import { useAppContext } from '../context/AppContext'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable'
import MoveModal from './MoveModal'
import SortableRow from './SortableRow'

export default function RootContent(): JSX.Element {
  const [subFolders, setSubFolders] = useState<FolderItem[]>([])
  const [sheets, setSheets] = useState<SheetItem[]>([])
  const [loading, setLoading] = useState(false)
  const [stats, setStats] = useState<GlobalStats | null>(null)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<number>>(new Set())
  const [selectedSheetIds, setSelectedSheetIds] = useState<Set<number>>(new Set())
  const { selectNode, refreshTree, isDark, bumpDataVersion, contentReloadSignal, ensureTreeData } = useAppContext()
  const [moveTarget, setMoveTarget] = useState<{
    type: 'folder' | 'sheet'
    id?: number
    name: string
    parentId?: number | null
    folderIds?: number[]
    sheetIds?: number[]
  } | null>(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const data = await ensureTreeData()
      setSubFolders(data.folders.filter(f => f.parent_id == null))
      setSheets(data.sheets.filter(s => s.folder_id == null))
      const s = await window.api.stats.global()
      setStats(s)
    } finally {
      setLoading(false)
    }
  }, [ensureTreeData])

  useEffect(() => {
    loadData()
  }, [loadData, contentReloadSignal])

  useEffect(() => {
    setSelectMode(false)
    setSelectedFolderIds(new Set())
    setSelectedSheetIds(new Set())
  }, [])

  const handleRandomProblem = async () => {
    const result = await window.api.problem.randomFromContext({})
    if (!result) {
      message.info('没有未完成的题目')
      return
    }
    selectNode({ id: result.sheet_id, type: 'sheet', name: result.name, highlightProblemId: result.id, highlightKey: Date.now() })
  }

  const applySort = async (type: 'folder' | 'sheet', mode: 'name-asc' | 'name-desc' | 'create') => {
    const dir = mode === 'name-asc' ? 1 : -1
    const comparator = (a: FolderItem | SheetItem, b: FolderItem | SheetItem): number => {
      if (mode === 'create') return a.id - b.id
      return a.name.localeCompare(b.name, 'zh-Hans-CN') * dir
    }
    const items = (input: { id: number }[]) => input.map((x, i) => ({ id: x.id, sortOrder: i }))
    if (type === 'folder') {
      const sorted = [...subFolders].sort(comparator as (a: FolderItem, b: FolderItem) => number)
      const unchanged = sorted.map(x => x.id).join(',') === subFolders.map(x => x.id).join(',')
      if (unchanged) { message.info(mode === 'create' ? '当前已是创建顺序' : '当前已按此顺序排列'); return }
      setSubFolders(sorted)
      await window.api.folder.sort({ items: items(sorted) })
    } else {
      const sorted = [...sheets].sort(comparator as (a: SheetItem, b: SheetItem) => number)
      const unchanged = sorted.map(x => x.id).join(',') === sheets.map(x => x.id).join(',')
      if (unchanged) { message.info(mode === 'create' ? '当前已是创建顺序' : '当前已按此顺序排列'); return }
      setSheets(sorted)
      await window.api.sheet.sort({ items: items(sorted) })
    }
    refreshTree()
  }

  const handleFolderDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = subFolders.findIndex(f => f.id === active.id)
    const newIndex = subFolders.findIndex(f => f.id === over.id)
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return
    const next = arrayMove(subFolders, oldIndex, newIndex)
    setSubFolders(next)
    window.api.folder.reorder({ items: next.map((f, i) => ({ id: f.id, sortOrder: i })) })
    refreshTree()
  }, [subFolders, refreshTree])

  const handleSheetDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = sheets.findIndex(s => s.id === active.id)
    const newIndex = sheets.findIndex(s => s.id === over.id)
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return
    const next = arrayMove(sheets, oldIndex, newIndex)
    setSheets(next)
    window.api.sheet.reorder({ items: next.map((s, i) => ({ id: s.id, sortOrder: i })) })
    refreshTree()
  }, [sheets, refreshTree])

  const createFolder = () => {
    let name = ''
    Modal.confirm({
      title: '新建文件夹',
      autoFocusButton: null,
      content: <AutoFocusInput placeholder="输入文件夹名称" onChange={e => { name = e.target.value }} onKeyDown={submitOnEnter} />,
      onOk: async () => {
        if (!name.trim()) { message.warning('名称不能为空'); return false }
        await window.api.folder.create({ name: name.trim() })
        message.success('文件夹已创建')
        bumpDataVersion()
        await refreshTree()
        await loadData()
      }
    })
  }

  const createSheet = () => {
    let name = ''
    Modal.confirm({
      title: '新建题单',
      autoFocusButton: null,
      content: <AutoFocusInput placeholder="输入题单名称" onChange={e => { name = e.target.value }} onKeyDown={submitOnEnter} />,
      onOk: async () => {
        if (!name.trim()) { message.warning('名称不能为空'); return false }
        await window.api.sheet.create({ name: name.trim() })
        message.success('题单已创建')
        bumpDataVersion()
        await refreshTree()
        await loadData()
      }
    })
  }

  const renameFolder = (id: number, currentName: string) => {
    let newName = currentName
    Modal.confirm({
      title: '重命名文件夹',
      autoFocusButton: null,
      content: <AutoFocusInput defaultValue={currentName} placeholder="输入新名称" onChange={e => { newName = e.target.value }} onKeyDown={submitOnEnter} />,
      onOk: async () => {
        if (!newName.trim()) { message.warning('名称不能为空'); return false }
        await window.api.folder.rename({ id, name: newName.trim() })
        await loadData()
        await refreshTree()
        message.success('已重命名')
      }
    })
  }

  const deleteFolder = (id: number) => {
    Modal.confirm({
      title: '确认删除',
      content: '删除后无法恢复，确认继续？',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        await window.api.folder.delete({ id })
        await refreshTree()
        await loadData()
        message.success('已删除')
      }
    })
  }

  const renameSheet = (id: number, currentName: string) => {
    let newName = currentName
    Modal.confirm({
      title: '重命名题单',
      autoFocusButton: null,
      content: <AutoFocusInput defaultValue={currentName} placeholder="输入新名称" onChange={e => { newName = e.target.value }} onKeyDown={submitOnEnter} />,
      onOk: async () => {
        if (!newName.trim()) { message.warning('名称不能为空'); return false }
        await window.api.sheet.rename({ id, name: newName.trim() })
        await loadData()
        await refreshTree()
        message.success('已重命名')
      }
    })
  }

  const deleteSheet = (id: number) => {
    Modal.confirm({
      title: '确认删除',
      content: '删除后无法恢复，确认继续？',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        await window.api.sheet.delete({ id })
        await refreshTree()
        await loadData()
        message.success('已删除')
      }
    })
  }

  const handleMoveConfirm = async (parentId: number | null) => {
    const target = moveTarget
    if (!target) return { success: false, error: '未选择目标' }
    if (target.folderIds || target.sheetIds) {
      for (const id of target.folderIds ?? []) {
        const r = await window.api.folder.move({ id, parentId })
        if (!r.success) return r
      }
      for (const id of target.sheetIds ?? []) {
        const r = await window.api.sheet.move({ id, folderId: parentId })
        if (!r.success) return r
      }
      if (target.folderIds?.length || target.sheetIds?.length) {
        setSelectMode(false)
        setSelectedFolderIds(new Set())
        setSelectedSheetIds(new Set())
        await refreshTree()
        await loadData()
      }
      return { success: true }
    }
    if (target.id == null) return { success: false, error: '未选择目标' }
    const result = target.type === 'folder'
      ? await window.api.folder.move({ id: target.id, parentId })
      : await window.api.sheet.move({ id: target.id, folderId: parentId })
    if (result.success) {
      await refreshTree()
      await loadData()
    }
    return result
  }

  const handleBatchMove = () => {
    const folderIds = [...selectedFolderIds]
    const sheetIds = [...selectedSheetIds]
    if (folderIds.length + sheetIds.length === 0) { message.info('未选择任何内容'); return }
    const topFolderIds = folderIds.filter(id => {
      const f = subFolders.find(x => x.id === id)
      return !(f && f.parent_id != null && folderIds.includes(f.parent_id))
    })
    setMoveTarget({
      type: 'folder',
      folderIds: topFolderIds,
      sheetIds,
      name: `所选内容（${folderIds.length + sheetIds.length} 项）`
    })
  }

  const handleBatchDelete = async () => {
    const total = selectedFolderIds.size + selectedSheetIds.size
    if (total === 0) { message.info('未选择任何内容'); return }
    Modal.confirm({
      title: '确认批量删除',
      content: `将删除 ${selectedFolderIds.size} 个文件夹和 ${selectedSheetIds.size} 个题单，不可恢复。`,
      okText: '删除',
      okType: 'danger',
      onOk: async () => {
        if (selectedFolderIds.size > 0) await window.api.folder.batchDelete({ ids: [...selectedFolderIds] })
        if (selectedSheetIds.size > 0) await window.api.sheet.batchDelete({ ids: [...selectedSheetIds] })
        setSelectedFolderIds(new Set())
        setSelectedSheetIds(new Set())
        setSelectMode(false)
        await refreshTree()
        await loadData()
        message.success('已删除')
      }
    })
  }

  const sortMenu: MenuProps['items'] = [
    { key: 'name-asc', label: '按名称 A-Z' },
    { key: 'name-desc', label: '按名称 Z-A' },
    { type: 'divider' },
    { key: 'create', label: '按创建顺序' },
  ]

  const pageMenuItems: MenuProps['items'] = [
    { key: 'new-folder', icon: <FolderOutlined />, label: '新建文件夹', onClick: createFolder },
    { key: 'new-sheet', icon: <OrderedListOutlined />, label: '新建题单', onClick: createSheet },
    { type: 'divider' },
    { key: 'sort-folders', icon: <FolderOutlined />, label: '排序子文件夹区域', children: sortMenu.map(item => ({ ...item, onClick: () => applySort('folder', item.key as 'name-asc' | 'name-desc' | 'create') })) },
    { key: 'sort-sheets', icon: <OrderedListOutlined />, label: '排序题单区域', children: sortMenu.map(item => ({ ...item, onClick: () => applySort('sheet', item.key as 'name-asc' | 'name-desc' | 'create') })) },
  ]

  const renderStats = () => {
    if (!stats) return null
    const rate = stats.totalProblems > 0
      ? Math.round((stats.completedProblems / stats.totalProblems) * 100) : 0
    return (
      <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
        全部 {stats.completedProblems}/{stats.totalProblems} ({rate}%)
      </Typography.Text>
    )
  }

  return (
    <Dropdown menu={{ items: pageMenuItems }} trigger={['contextMenu']}>
      <div style={{ minHeight: '100%' }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 20, float: 'right', marginTop: 4 }}>
        <Button size="small" icon={<SelectOutlined />} type={selectMode ? 'primary' : 'default'} onClick={() => { setSelectMode(v => !v); setSelectedFolderIds(new Set()); setSelectedSheetIds(new Set()) }}>选择</Button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>全部内容</Typography.Title>
        <Space>
          <Button size="small" icon={<ThunderboltOutlined />} onClick={handleRandomProblem}>随机跳题</Button>
        </Space>
      </div>
      {renderStats()}

      {loading ? <Spin style={{ display: 'block', marginTop: 60, textAlign: 'center' }} /> : (
        <>
          {subFolders.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>子文件夹</Typography.Text>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleFolderDragEnd}>
                <SortableContext items={subFolders.map(f => f.id)} strategy={verticalListSortingStrategy}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {subFolders.map(f => {
                      const folderMenuItems: MenuProps['items'] = [
                        { key: 'rename', label: '重命名', onClick: () => renameFolder(f.id, f.name) },
                        { key: 'move', label: '移动到...', icon: <ArrowUpOutlined />, onClick: () => setMoveTarget({ type: 'folder', id: f.id, name: f.name, parentId: f.parent_id }) },
                        { key: 'delete', label: '删除', danger: true, onClick: () => deleteFolder(f.id) },
                        { type: 'divider' },
                        { key: 'sort', label: '排序当前区域', children: sortMenu.map(item => ({ ...item, onClick: () => applySort('folder', item.key as 'name-asc' | 'name-desc' | 'create') })) },
                      ]
                      return (
                        <Dropdown key={f.id} menu={{ items: folderMenuItems }} trigger={['contextMenu']}>
                          <div onContextMenu={e => e.stopPropagation()}>
                            <SortableRow
                              id={f.id}
                              disabled={selectMode}
                              isDark={isDark}
                              checked={selectedFolderIds.has(f.id)}
                              onCheckChange={v => setSelectedFolderIds(prev => { const n = new Set(prev); v ? n.add(f.id) : n.delete(f.id); return n })}
                              onClick={() => { if (!selectMode) selectNode({ id: f.id, type: 'folder', name: f.name }) }}
                              actions={
                                <>
                                  <Tooltip title="重命名">
                                    <Button type="text" size="small" icon={<EditOutlined />} onClick={() => renameFolder(f.id, f.name)} />
                                  </Tooltip>
                                  <Tooltip title="移动到...">
                                    <Button type="text" size="small" icon={<ArrowUpOutlined />} onClick={() => setMoveTarget({ type: 'folder', id: f.id, name: f.name, parentId: f.parent_id })} />
                                  </Tooltip>
                                  <Tooltip title="删除">
                                    <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => deleteFolder(f.id)} />
                                  </Tooltip>
                                </>
                              }
                            >
                              <FolderOutlined /> {f.name}
                            </SortableRow>
                          </div>
                        </Dropdown>
                      )
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          )}

          {sheets.length > 0 && (
            <div>
              <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>题单</Typography.Text>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleSheetDragEnd}>
                <SortableContext items={sheets.map(s => s.id)} strategy={verticalListSortingStrategy}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {sheets.map(s => {
                      const sheetMenuItems: MenuProps['items'] = [
                        { key: 'rename', label: '重命名', onClick: () => renameSheet(s.id, s.name) },
                        { key: 'move', label: '移动到...', icon: <ArrowUpOutlined />, onClick: () => setMoveTarget({ type: 'sheet', id: s.id, name: s.name, parentId: s.folder_id }) },
                        { key: 'delete', label: '删除', danger: true, onClick: () => deleteSheet(s.id) },
                        { type: 'divider' },
                        { key: 'sort', label: '排序当前区域', children: sortMenu.map(item => ({ ...item, onClick: () => applySort('sheet', item.key as 'name-asc' | 'name-desc' | 'create') })) },
                      ]
                      return (
                        <Dropdown key={s.id} menu={{ items: sheetMenuItems }} trigger={['contextMenu']}>
                          <div onContextMenu={e => e.stopPropagation()}>
                            <SortableRow
                              id={s.id}
                              disabled={selectMode}
                              isDark={isDark}
                              checked={selectedSheetIds.has(s.id)}
                              onCheckChange={v => setSelectedSheetIds(prev => { const n = new Set(prev); v ? n.add(s.id) : n.delete(s.id); return n })}
                              onClick={() => { if (!selectMode) selectNode({ id: s.id, type: 'sheet', name: s.name }) }}
                              actions={
                                <>
                                  <Tooltip title="重命名">
                                    <Button type="text" size="small" icon={<EditOutlined />} onClick={() => renameSheet(s.id, s.name)} />
                                  </Tooltip>
                                  <Tooltip title="移动到...">
                                    <Button type="text" size="small" icon={<ArrowUpOutlined />} onClick={() => setMoveTarget({ type: 'sheet', id: s.id, name: s.name, parentId: s.folder_id })} />
                                  </Tooltip>
                                  <Tooltip title="删除">
                                    <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => deleteSheet(s.id)} />
                                  </Tooltip>
                                </>
                              }
                            >
                              <OrderedListOutlined /> {s.name}
                            </SortableRow>
                          </div>
                        </Dropdown>
                      )
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          )}

          {subFolders.length === 0 && sheets.length === 0 && (
            <Empty description="暂无内容，点击上方按钮新建" style={{ marginTop: 60 }} />
          )}
        </>
      )}

      {selectMode && (
        <div style={{ position: 'sticky', bottom: 0, zIndex: 10, background: isDark ? '#1f1f1f' : '#fff', borderTop: `1px solid ${isDark ? '#333' : '#d9d9d9'}`, padding: '8px 16px', marginTop: 16, display: 'flex', justifyContent: 'center' }}>
          <Space>
            <Button size="small" icon={<CheckSquareOutlined />} onClick={() => { subFolders.forEach(f => setSelectedFolderIds(prev => new Set(prev).add(f.id))); sheets.forEach(s => setSelectedSheetIds(prev => new Set(prev).add(s.id))) }}>全选</Button>
            <Button size="small" onClick={() => { setSelectedFolderIds(new Set()); setSelectedSheetIds(new Set()) }}>取消选择</Button>
            <Button size="small" icon={<ArrowUpOutlined />} onClick={handleBatchMove}>移动到...</Button>
            <Button size="small" danger icon={<DeleteOutlined />} onClick={handleBatchDelete}>删除</Button>
          </Space>
        </div>
      )}
      <MoveModal
        visible={!!moveTarget}
        type={moveTarget?.type ?? 'folder'}
        itemName={moveTarget?.name ?? ''}
        excludeIds={moveTarget?.folderIds && moveTarget.folderIds.length > 0 ? moveTarget.folderIds : undefined}
        multi={!!moveTarget?.folderIds || !!moveTarget?.sheetIds}
        onClose={() => setMoveTarget(null)}
        onConfirm={handleMoveConfirm}
      />
      </div>
    </Dropdown>
  )
}
