import { useState, useSyncExternalStore } from 'react'
import Taro from '@tarojs/taro'
import { Text, View } from '@tarojs/components'
import { getChartExpandSession, subscribeChartExpand } from '../../components/charts/chartExpandSession'
import '../index/index.scss'
import '../../components/charts/chartExperience.scss'
import '../../components/charts/interactive3d.scss'
import '../../components/charts/scientific.scss'
import './index.scss'

export default function ChartExpandPage() {
  let session = useSyncExternalStore(subscribeChartExpand, getChartExpandSession)
  let [zoom, setZoom] = useState(100)
  let [settings, setSettings] = useState(false)
  let padTop = 28
  try {
    let sys = Taro.getSystemInfoSync()
    padTop = (sys.statusBarHeight || 20) + 8
    let menu = Taro.getMenuButtonBoundingClientRect()
    if (menu && menu.bottom) padTop = menu.bottom + 8
  } catch {}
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
          <Text>画布宽度</Text>
          {[100, 125, 150, 200].map(value => action('zoom-btn', `${value}%`, () => setZoom(value), zoom === value))}
        </View>
        {action('stage-settings-toggle', settings ? '收起样式' : '样式设置', () => setSettings(value => !value))}
        {action('stage-close', '退出放大 ×', () => Taro.navigateBack({ delta: 1 }))}
      </View>
    </View>
    <View className={`stage-body ${settings ? 'with-settings' : ''}`}>
      <View className='chart-stage-scroll'>
        <View className='chart-stage-content' style={{ width: `${zoom}%` }}>{session.renderChart()}</View>
      </View>
      {settings && <View className='stage-settings'><Text className='stage-settings-title'>即时调整 · 修改自动保留</Text>{session.renderStyle()}</View>}
    </View>
    <Text className='stage-footer'>超宽内容在画布内滚动 · 专业图点击查看数值 · 3D 拖动旋转</Text>
    </View>
  </View>
}
