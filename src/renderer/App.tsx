import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { ConfigProvider, theme, Layout, Typography, Spin, Button, message, Modal, Space, Switch } from 'antd'
import { FolderAddOutlined, OrderedListOutlined, ImportOutlined, ExportOutlined, SunOutlined, MoonOutlined, ThunderboltOutlined, HistoryOutlined } from '@ant-design/icons'
import { submitOnEnter } from './utils'
import { AutoFocusInput } from './components/AutoFocusInput'
import { AppProvider, useAppContext } from './context/AppContext'
import type { SelectedNode } from './types'
import DirectoryTree from './components/DirectoryTree'
import SearchPanel from './components/SearchPanel'

// Heavy views are split into their own chunks so the sidebar can paint before they load.
const RootContent = lazy(() => import('./components/RootContent'))
const SheetContent = lazy(() => import('./components/SheetContent'))
const FolderContent = lazy(() => import('./components/FolderContent'))
const MarkdownImport = lazy(() => import('./components/MarkdownImport'))
const OperationLog = lazy(() => import('./components/OperationLog'))

const { Sider, Content } = Layout

const contentFallback = (
  <div style={{ display: 'flex', justifyContent: 'center', marginTop: 80 }}>
    <Spin />
  </div>
)

function AppLayout(): JSX.Element {
  const { selectedNode, refreshTree, selectNode, treeVersion, dataVersion, isDark, toggleTheme, bumpDataVersion, bumpContentReload, ensureTreeData } = useAppContext()
  const { token } = theme.useToken()
  const [mdImportVisible, setMdImportVisible] = useState(false)
  const [opLogVisible, setOpLogVisible] = useState(false)
  const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null)

  const loadGlobalStats = useCallback(async () => {
    const stats = await window.api.stats.global()
    setGlobalStats(stats)
  }, [])

  useEffect(() => {
    // Wait for the (possibly still initializing) database before querying stats,
    // and refresh the stats whenever the tree or data changes.
    ensureTreeData().then(() => loadGlobalStats()).catch(() => {})
  }, [loadGlobalStats, treeVersion, dataVersion, ensureTreeData])

  useEffect(() => {
    const root = document.documentElement
    if (isDark) {
      root.style.setProperty('--scrollbar-track', '#1f1f1f')
      root.style.setProperty('--scrollbar-thumb', '#555')
      root.style.setProperty('--scrollbar-thumb-hover', '#777')
    } else {
      root.style.setProperty('--scrollbar-track', '#f1f1f1')
      root.style.setProperty('--scrollbar-thumb', '#c1c1c1')
      root.style.setProperty('--scrollbar-thumb-hover', '#a1a1a1')
    }
  }, [isDark])

  const handleExport = async () => {
    const result = await window.api.markdown.export()
    if (result.success) {
      message.success('导出成功')
    }
  }

  const getParentContext = useCallback(async (node: SelectedNode | null): Promise<{ parentId: number | undefined; hint: string }> => {
    if (!node) return { parentId: undefined, hint: '将创建在根目录' }
    if (node.type === 'folder') return { parentId: node.id, hint: `将在"${node.name}"下创建` }
    if (node.type === 'sheet' || node.type === 'part') {
      if (node.folderId != null) {
        const data = await ensureTreeData()
        const folder = data.folders.find(f => f.id === node.folderId)
        return { parentId: node.folderId, hint: `将在"${folder?.name || ''}"下创建` }
      }
      const data = await ensureTreeData()
      const sheet = data.sheets.find(s => s.id === node.id)
      const fid = sheet?.folder_id ?? undefined
      if (fid != null) {
        const folder = data.folders.find(f => f.id === fid)
        return { parentId: fid, hint: `将在"${folder?.name || ''}"下创建` }
      }
      return { parentId: undefined, hint: '将创建在根目录' }
    }
    return { parentId: undefined, hint: '将创建在根目录' }
  }, [ensureTreeData])

  const handleNewFolder = async () => {
    const context = await getParentContext(selectedNode)
    let name = ''
    Modal.confirm({
      title: '新建文件夹',
      autoFocusButton: null,
      content: (
        <div>
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>{context.hint}</Typography.Text>
          <AutoFocusInput
            placeholder="输入文件夹名称"
            onChange={e => { name = e.target.value }}
            onKeyDown={submitOnEnter}
          />
        </div>
      ),
      onOk: async () => {
        if (!name.trim()) {
          message.warning('名称不能为空')
          return false
        }
        await window.api.folder.create({ name: name.trim(), parentId: context.parentId })
        await refreshTree()
        message.success('文件夹已创建')
      }
    })
  }

  const handleNewSheet = async () => {
    const context = await getParentContext(selectedNode)
    let name = ''
    Modal.confirm({
      title: '新建题单',
      autoFocusButton: null,
      content: (
        <div>
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>{context.hint}</Typography.Text>
          <AutoFocusInput
            placeholder="输入题单名称"
            onChange={e => { name = e.target.value }}
            onKeyDown={submitOnEnter}
          />
        </div>
      ),
      onOk: async () => {
        if (!name.trim()) {
          message.warning('名称不能为空')
          return false
        }
        const result = await window.api.sheet.create({ name: name.trim(), folderId: context.parentId })
        selectNode({ id: result.id, type: 'sheet', name: name.trim(), folderId: context.parentId })
        await refreshTree()
        message.success('题单已创建')
      }
    })
  }

  const handleRandomProblem = async (folderId?: number) => {
    const result = await window.api.problem.randomFromContext({ folderId })
    if (!result) {
      message.info('没有未完成的题目')
      return
    }
    selectNode({ id: result.sheet_id, type: 'sheet', name: result.name, highlightProblemId: result.id, highlightKey: Date.now() })
  }

  const renderContent = () => {
    if (!selectedNode) {
      return <RootContent />
    }
    if (selectedNode.type === 'sheet') {
      return <SheetContent
        sheetId={selectedNode.id}
        activePartId={selectedNode.partId}
        highlightProblemId={selectedNode.highlightProblemId}
        highlightKey={selectedNode.highlightKey}
        onSelectPart={(partId, partTitle) => {
          if (selectedNode?.type === 'sheet') selectNode({ id: selectedNode.id, type: 'sheet', name: selectedNode.name, partId, partName: partTitle, folderId: selectedNode.folderId })
        }}
      />
    }
    if (selectedNode.type === 'folder') {
      return <FolderContent folderId={selectedNode.id} />
    }
    return null
  }

  const renderGlobalStats = () => {
    if (!globalStats) return null
    const rate = globalStats.totalProblems > 0
      ? Math.round((globalStats.completedProblems / globalStats.totalProblems) * 100) : 0
    return (
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
        全局 {globalStats.completedProblems}/{globalStats.totalProblems} ({rate}%)
      </Typography.Text>
    )
  }

  return (
    <Layout style={{ height: '100vh', background: token.colorBgContainer }}>
      <Sider width={320} style={{ background: token.colorBgContainer, borderRight: `1px solid ${token.colorBorderSecondary}` }}>
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
          <div style={{ flex: 1, overflow: 'auto', background: token.colorBgContainer }} onClick={() => selectNode(null)}>
            <div style={{ padding: '16px', borderBottom: `1px solid ${token.colorBorderSecondary}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }} onClick={e => e.stopPropagation()}>
              <div>
                <Typography.Title level={5} style={{ margin: 0, cursor: 'pointer' }} onClick={() => selectNode(null)}>TODO列表</Typography.Title>
                {renderGlobalStats()}
              </div>
              <Switch
                checkedChildren={<MoonOutlined />}
                unCheckedChildren={<SunOutlined />}
                checked={isDark}
                onChange={toggleTheme}
                size="small"
              />
            </div>
            <div style={{ padding: '8px 16px', borderBottom: `1px solid ${token.colorBorderSecondary}` }} onClick={e => e.stopPropagation()}>
              <Space size={4}>
                <Button size="small" icon={<FolderAddOutlined />} onClick={handleNewFolder}>新建文件夹</Button>
                <Button size="small" icon={<OrderedListOutlined />} onClick={handleNewSheet}>新建题单</Button>
                <Button size="small" icon={<ImportOutlined />} onClick={() => setMdImportVisible(true)}>导入</Button>
              </Space>
            </div>
            <div onClick={e => e.stopPropagation()}><SearchPanel /></div>
            <div onClick={e => e.stopPropagation()}><DirectoryTree /></div>
          </div>
          <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, background: token.colorBgContainer, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
            <Button size="small" icon={<ExportOutlined />} onClick={handleExport}>导出</Button>
            <Button size="small" icon={<HistoryOutlined />} onClick={() => setOpLogVisible(true)}>日志</Button>
          </div>
        </div>
      </Sider>
      <Layout style={{ minHeight: 0, background: token.colorBgContainer }}>
        <Content id="scroll-container" style={{ padding: '24px', overflow: 'auto', background: token.colorBgContainer, minHeight: 0, scrollBehavior: 'auto' }} onClick={() => {
          if (selectedNode?.type === 'sheet' && selectedNode.partId != null) {
            selectNode({ id: selectedNode.id, type: 'sheet', name: selectedNode.name, folderId: selectedNode.folderId })
          }
        }}>
          <Suspense fallback={contentFallback}>{renderContent()}</Suspense>
        </Content>
      </Layout>
      {mdImportVisible && (
        <Suspense fallback={null}>
          <MarkdownImport
            visible={mdImportVisible}
            onClose={() => setMdImportVisible(false)}
            selectedNode={selectedNode}
            onImported={() => { refreshTree(); bumpDataVersion(); bumpContentReload(); setMdImportVisible(false); loadGlobalStats() }}
          />
        </Suspense>
      )}
      {opLogVisible && (
        <Suspense fallback={null}>
          <OperationLog visible={opLogVisible} onClose={() => setOpLogVisible(false)} />
        </Suspense>
      )}
    </Layout>
  )
}

function AppThemeWrapper(): JSX.Element {
  const { isDark } = useAppContext()
  return (
    <ConfigProvider theme={{ algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
      <AppLayout />
    </ConfigProvider>
  )
}

export default function App(): JSX.Element {
  return (
    <AppProvider>
      <AppThemeWrapper />
    </AppProvider>
  )
}
