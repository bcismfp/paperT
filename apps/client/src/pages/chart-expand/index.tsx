import { useEffect, useState, useSyncExternalStore } from 'react'
import Taro from '@tarojs/taro'
import { ScrollView, Slider, Text, View } from '@tarojs/components'
import { getChartExpandSession, subscribeChartExpand } from '../../components/charts/chartExpandSession'
import { getSpatialZoomApi, relayoutSpatialChart, SpatialZoomDock, subscribeSpatialZoomApi } from '../../components/charts/Interactive3DChart'
import '../index/index.scss'
import '../../components/charts/chartExperience.scss'
import '../../components/charts/interactive3d.scss'
import '../../components/charts/scientific.scss'
import './index.scss'

export default function ChartExpandPage() {
  let session = useSyncExternalStore(subscribeChartExpand, getChartExpandSession)
  let [zoom, setZoom] = useState(100)
  let [settings, setSettings] = useState(false)
  let [paneWidth, setPaneWidth] = useState(0)
  let [naturalHeight, setNaturalHeight] = useState(0)
  let spatial = useSyncExternalStore(subscribeSpatialZoomApi, getSpatialZoomApi)
  useEffect(() => {
    let timer = setTimeout(() => relayoutSpatialChart(), 60)
    return () => clearTimeout(timer)
  }, [settings])
  useEffect(() => {
    let cancelled = false
    let measure = () => {
      if (cancelled) return
      let query = Taro.createSelectorQuery()
      query.select('.chart-expand-page .chart-stage-scroll').boundingClientRect()
      query.select('.chart-expand-page .zoom-natural').fields({ size: true })
      query.exec(res => {
        if (cancelled) return
        let pane = res && res[0]
        let natural = res && res[1]
        if (pane?.width > 0) {
          let width = Math.round(pane.width)
          setPaneWidth(current => current === width ? current : width)
        }
        if (natural?.height > 0) {
          let reported = natural.height
          let scale = zoom / 100
          setNaturalHeight(current => {
            let layout = reported
            if (current > 0 && scale !== 1 && reported > current * (1 + scale) / 2) layout = reported / scale
            layout = Math.round(layout)
            return current === layout ? current : layout
          })
        }
      })
    }
    Taro.nextTick(measure)
    let timer = setTimeout(measure, 80)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [settings, zoom, session])
  let padTop = 28
  try {
    let sys = Taro.getSystemInfoSync()
    padTop = (sys.statusBarHeight || 20) + 8
    let menu = Taro.getMenuButtonBoundingClientRect()
    if (menu && menu.bottom) padTop = menu.bottom + 8
  } catch {}
  let applyZoom = (value: number) => setZoom(Math.max(50, Math.min(200, Math.round(value))))
  let spatialChart = Boolean(session?.spatial)
  let shownZoom = spatial ? spatial.zoom : zoom
  let layoutZoom = spatialChart ? 100 : zoom
  let changeZoom = (value: number) => {
    let next = Math.max(50, Math.min(200, Math.round(value)))
    if (spatialChart) {
      spatial?.setZoom(next)
      return
    }
    applyZoom(next)
  }
  let action = (className: string, label: string, onClick: () => void, active?: boolean) =>
    <View key={label} className={`${className}${active ? ' active' : ''}`} hoverClass='none' onClick={onClick}><Text>{label}</Text></View>
  if (!session) {
    return <View className='chart-expand-page'><Text className='chart-expand-empty'>没有可放大的图表，请返回后重新生成。</Text></View>
  }
  return <View className='chart-expand-page'>
    <View className='chart-stage is-expanded' style={{ paddingTop: `${padTop}px` }}>
    <View className='chart-stage-bar'>
      <View className='stage-heading'>
        <Text className='stage-eyebrow'>FOCUS VIEW</Text>
        <Text className='stage-title'>{session.title}</Text>
      </View>
      <View className='stage-actions'>
        <View className='stage-zoom'>
          <Text>缩放</Text>
          {[100, 125, 150, 200].map(value => action('zoom-btn', `${value}%`, () => changeZoom(value), shownZoom === value))}
        </View>
        {action('stage-settings-toggle', settings ? '收起样式' : '样式设置', () => setSettings(value => !value))}
        {action('stage-close', '退出放大 ×', () => Taro.navigateBack({ delta: 1 }))}
      </View>
    </View>
    <View className={`stage-body ${settings ? 'with-settings' : ''}`}>
      <View className='stage-chart-pane'>
      {spatialChart ? <View className='chart-stage-scroll spatial-expand-hold'>{session.renderChart()}</View> : <ScrollView className='chart-stage-scroll' scrollX scrollY enhanced showScrollbar={false}>
        <View className='zoom-slot' style={{ width: paneWidth ? `${Math.round(paneWidth * layoutZoom / 100)}px` : '100%', height: naturalHeight ? `${Math.round(naturalHeight * layoutZoom / 100)}px` : 'auto' }}>
          <View className='zoom-layer' style={{ width: paneWidth ? `${paneWidth}px` : '100%', transform: `scale(${layoutZoom / 100})`, transformOrigin: '0 0' }}>
            <View className='zoom-natural chart-stage-content'>{session.renderChart()}</View>
          </View>
        </View>
      </ScrollView>}
      {spatialChart ? (spatial ? <View className='zoom-range is-spatial'><SpatialZoomDock api={spatial} /></View> : null) : <View className='zoom-range'>
        <Text className='zoom-range-label'>{zoom}%</Text>
        <Slider className='zoom-range-slider' min={50} max={200} step={1} value={zoom} activeColor='#2563eb' backgroundColor='#d5e2f4' blockSize={14} onChanging={event => changeZoom(Number(event.detail.value))} onChange={event => changeZoom(Number(event.detail.value))} />
      </View>}
      </View>
      {settings && <View className='stage-settings'><Text className='stage-settings-title'>即时调整 · 修改自动保留</Text>{session.renderStyle()}</View>}
    </View>
    <Text className='stage-footer'>超宽内容在画布内滚动 · 专业图点击查看数值 · 3D 拖动旋转</Text>
    </View>
  </View>
}
