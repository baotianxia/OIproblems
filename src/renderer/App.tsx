import { useState, useEffect, useCallback } from 'react'
import { ConfigProvider, theme, Layout, Typography, Spin, Button, message, Modal, Space, Switch } from 'antd'
import { FolderAddOutlined, OrderedListOutlined, ImportOutlined, ExportOutlined, SunOutlined, MoonOutlined, ThunderboltOutlined, HistoryOutlined } from '@ant-design/icons'
import { submitOnEnter } from './utils'
import { AutoFocusInput } from './components/AutoFocusInput'
import { AppProvider, useAppContext } from './context/AppContext'
import type { SelectedNode } from './types'
import DirectoryTree from './components/DirectoryTree'
import SheetContent from './components/SheetContent'
import FolderContent from './components/FolderContent'
import SearchPanel from './components/SearchPanel'
import MarkdownImport from './components/MarkdownImport'
import OperationLog from './components/OperationLog'

const { Sider, Content } = Layout

function AppLayout(): JSX.Element {
  const { selectedNode, refreshTree, selectNode, treeVersion, dataVersion, isDark, toggleTheme, bumpDataVersion, bumpContentReload } = useAppContext()
  const { token } = theme.useToken()
  const [initialLoading, setInitialLoading] = useState(true)
  const [mdImportVisible, setMdImportVisible] = useState(false)
  const [opLogVisible, setOpLogVisible] = useState(false)
  const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null)

  const loadGlobalStats = useCallback(async () => {
    const stats = await window.api.stats.global()
    setGlobalStats(stats)
  }, [])

  useEffect(() => {
    (async () => {
      setInitialLoading(false)
      refreshTree()
    })()
  }, [])

  useEffect(() => {
    loadGlobalStats()
  }, [loadGlobalStats, treeVersion, dataVersion])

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
        const data = await window.api.tree.get()
        const folder = data.folders.find(f => f.id === node.folderId)
        return { parentId: node.folderId, hint: `将在"${folder?.name || ''}"下创建` }
      }
      const data = await window.api.tree.get()
      const sheet = data.sheets.find(s => s.id === node.id)
      const fid = sheet?.folder_id ?? undefined
      if (fid != null) {
        const folder = data.folders.find(f => f.id === fid)
        return { parentId: fid, hint: `将在"${folder?.name || ''}"下创建` }
      }
      return { parentId: undefined, hint: '将创建在根目录' }
    }
    return { parentId: undefined, hint: '将创建在根目录' }
  }, [])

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
      return (
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100%', color: token.colorTextQuaternary, gap: 16 }}>
          <Typography.Text type="secondary">选择一个文件夹或题单开始</Typography.Text>
          <Button icon={<ThunderboltOutlined />} onClick={() => handleRandomProblem()}>全库随机跳题</Button>
        </div>
      )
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

  if (initialLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: token.colorBgContainer }}>
        <Spin size="large" />
      </div>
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
          {renderContent()}
        </Content>
      </Layout>
      <MarkdownImport
        visible={mdImportVisible}
        onClose={() => setMdImportVisible(false)}
        selectedNode={selectedNode}
        onImported={() => { refreshTree(); bumpDataVersion(); bumpContentReload(); setMdImportVisible(false); loadGlobalStats() }}
      />
      <OperationLog visible={opLogVisible} onClose={() => setOpLogVisible(false)} />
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
