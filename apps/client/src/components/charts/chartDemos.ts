import type { ChartType, ChartMapping } from '../../pages/index/index'

export type ChartDemo = { title: string; insight: string; source: string; mapping?: Partial<ChartMapping>; limitation?: string }
const csv = (headers: string[], rows: (string | number)[][]) => [headers, ...rows].map(row => row.join(',')).join('\n')
const commute = csv(['日期', '用户', '通勤公里'], ['周一', '周二', '周三', '周四', '周五'].flatMap((day, i) => ['林', '陈', '周'].map((name, j) => [day, name, [[12, 8, 18], [14, 9, 17], [10, 8, 22], [15, 10, 18], [11, 8, 20]][i][j]])))
const trend = csv(['月份', '产品', '活跃用户'], Array.from({length: 8}, (_, i) => ['桌面版', '移动版'].map((name, j) => [`${i + 1}月`, name, j ? [20, 25, 38, 52, 74, 95, 128, 165][i] : [80, 88, 95, 103, 108, 110, 114, 116][i]])).flat())
const distributions = csv(['样本', '方案', '耗时毫秒'], ['稳定方案', '波动方案', '双峰方案'].flatMap((name, g) => Array.from({length: 32}, (_, i) => [`S${g}-${i}`, name, Math.round(g === 0 ? 48 + Math.sin(i * 2.4) * 7 + i % 3 : g === 1 ? 48 + Math.sin(i * 1.9) * 23 + i % 5 : (i < 16 ? 28 : 72) + Math.sin(i) * 6)])))
const relation = csv(['学习小时', '测验分数', '小组', '样本人数'], Array.from({length: 24}, (_, i) => [+(1 + i * .4).toFixed(1), +(42 + i * 1.8 + Math.sin(i * 2) * 7).toFixed(1), i % 2 ? '辅导组' : '自主组', 8 + i % 7 * 4]))
const matrix = csv(['时段', '工作日', '到访人数'], ['上午', '午间', '下午', '夜间'].flatMap((t, i) => ['周一', '周二', '周三', '周四', '周五'].map((d, j) => [t, d, [[20, 25, 30, 28, 38], [55, 62, 58, 72, 90], [38, 42, 48, 45, 60], [15, 18, 21, 36, 78]][i][j]])))
const surface = csv(['X', 'Y', 'Z'], Array.from({length: 9}, (_, i) => Array.from({length: 9}, (_, j) => { const x = (i - 4) / 2, y = (j - 4) / 2; return [x, y, +(5 * Math.exp(-(x*x+y*y)/2) + Math.sin(x)*.6).toFixed(3)] })).flat())
const spatial = csv(['X', 'Y', 'Z', '群组'], ['A群', 'B群', 'C群'].flatMap((g, k) => Array.from({length: 16}, (_, i) => [+(k * 3 + Math.sin(i * 1.7)).toFixed(2), +(k === 1 ? 4 + Math.cos(i) : Math.cos(i) + k).toFixed(2), +(Math.sin(i * 2.3) + (k === 2 ? 5 : k)).toFixed(2), g])))
const mix = csv(['渠道', '收入万元'], [['订阅', 52], ['企业服务', 26], ['培训', 14], ['其他', 8]])
const rank = csv(['原因', '故障次数'], [['配置错误', 64], ['网络中断', 38], ['超时', 21], ['权限', 10], ['格式', 6], ['其他', 3]])
const multi = csv(['车型', '续航', '空间', '性能', '经济性'], [['城市型', 60, 65, 55, 95], ['家庭型', 80, 95, 65, 70], ['运动型', 65, 55, 98, 40], ['长途型', 98, 80, 75, 55]])
const rawMapping: Partial<ChartMapping> = { xIndex: 0, valueIndexes: [1], seriesIndex: 2, sizeIndex: 3, aggregation: 'raw' }

export const chartDemos: Record<ChartType, ChartDemo> = {
  bar: { title: '三位用户的一周通勤', insight: '每一天并排展示三个人，既比较人与人，也比较每日波动。', source: commute },
  'horizontal-bar': { title: '故障原因优先级', insight: '长类别名称横向排布，直接找到最值得优先解决的问题。', source: rank },
  matrix: { title: '图书馆到访高峰', insight: '同时保留时段和工作日，定位周五午间与夜间高峰，并核对合计。', source: matrix },
  line: { title: '移动端追上桌面端', insight: '两条趋势线展示增长速度与交叉时点，而不是只比较期末总量。', source: trend },
  area: { title: '产品用户规模演变', insight: '填充面积强化规模感，同时保留两条产品增长轨迹。', source: trend },
  step: { title: '分阶段生效的运费', insight: '运费在重量门槛处跳变，阶梯线不会暗示区间内连续涨价。', source: csv(['重量区间', '运费元'], [['0–1kg', 8], ['1–2kg', 8], ['2–3kg', 12], ['3–4kg', 12], ['4–5kg', 18], ['5–6kg', 18]]) },
  lollipop: { title: '六类故障频次', insight: '用端点突出数值，细杆减少大面积色块，便于比较较多项目。', source: rank },
  boxplot: { title: '同均值不同稳定性', insight: '三组耗时均值接近，但四分位范围明显不同；箱体显示稳定程度。', source: distributions },
  violin: { title: '揭示均值掩盖的双峰', insight: '稳定、分散和双峰三种分布并列，形状比单个平均数更有信息。', source: distributions },
  strip: { title: '逐个查看实验观测', insight: '每个点是一条真实观测，直接比较三组离散程度与密集区。', source: distributions },
  density: { title: '识别单峰与双峰', insight: '平滑分布突出耗时的集中区，注意双峰组不是单一典型人群。', source: distributions },
  histogram: { title: '服务响应的长尾', insight: '大部分请求很快，少量慢请求形成长尾；均值无法描述这种形状。', source: csv(['请求', '响应毫秒'], Array.from({length: 80}, (_, i) => [`R${i}`, Math.round(20 + Math.pow(i / 79, 4) * 260)])), mapping: { xIndex: 0, valueIndexes: [1], seriesIndex: null } },
  scatter: { title: '学习投入与成绩', insight: '看整体相关趋势，也保留同等投入下的个体差异；颜色区分小组。', source: relation, mapping: rawMapping },
  bubble: { title: '投入、表现与样本量', insight: '横轴是学习投入，纵轴是成绩，气泡面积增加样本人数这一维。', source: relation, mapping: rawMapping },
  dumbbell: { title: '改造前后的满意度', insight: '同一项目两个端点之间的距离就是改善幅度。', source: csv(['服务', '改造前', '改造后'], [['预约', 42, 83], ['咨询', 68, 78], ['办理', 51, 88], ['回访', 75, 80], ['指引', 35, 76]]), mapping: { valueIndexes: [2], secondaryIndex: 1 } },
  '3d-scatter': { title: '三个空间样本簇', insight: '旋转查看被二维投影遮挡的组间距离，点击点核对三轴坐标。', source: spatial, mapping: { xIndex: 0, valueIndexes: [1], zIndex: 2, seriesIndex: 3 } },
  '3d-surface': { title: '连续响应面与峰值', insight: '完整九乘九网格展示高度峰值和斜坡；拖动观察另一侧的变化。', source: surface },
  '3d-mesh': { title: '响应面的采样网格', insight: '线框让采样位置、网格疏密与曲面形状同时可见。', source: surface },
  'correlation-heatmap': { title: '投入、表现与疲劳的关系', insight: '同时识别正相关、负相关和弱相关；颜色围绕零对称，系数保留精确值。', source: csv(['学习投入', '表现', '疲劳', '兴趣'], Array.from({length: 20}, (_, i) => [i+2, 40+i*2+Math.sin(i)*4, 75-i*1.8+Math.cos(i)*6, 50+Math.sin(i*2.7)*20])), mapping: { valueIndexes: [0,1,2,3], xIndex: null, seriesIndex: null } },
  heatmap: { title: '各地区月度增减', insight: '暖色与冷色分别表达正负变化，零附近淡色，定位增长和下滑。', source: csv(['地区', '月份', '变化百分比'], ['华东','华南','华北','西部'].flatMap((n,i) => ['一月','二月','三月','四月'].map((m,j) => [n,m,[[-12,-4,8,18],[4,12,20,24],[-18,-10,-5,2],[2,-3,5,15]][i][j]]))) },
  contour: { title: '二维温度场', insight: '在二维网格上定位高温中心和周围变化。', source: csv(['横坐标','纵坐标','温度'], ['X1','X2','X3','X4','X5'].flatMap((x,i)=>['Y1','Y2','Y3','Y4','Y5'].map((y,j)=>[x,y,+(50-6*((i-2)**2+(j-2)**2)).toFixed(1)]))), limitation: '当前为网格色阶视图，尚未绘制真正的等值线。' },
  regression: { title: '线性趋势与观测偏离', insight: '学习时间与成绩呈正相关，可查看拟合方程和相关系数。', source: relation, mapping: rawMapping, limitation: '当前显示散点、拟合方程与相关系数，尚未提供置信区间。' },
  combo: { title: '实际与目标同轴对照', insight: '柱表示实际，线表示目标；两者使用相同单位，避免双轴误导。', source: csv(['季度','实际万元','目标万元'], [['Q1',72,85],['Q2',94,95],['Q3',118,110],['Q4',142,130]]), mapping: { valueIndexes: [1,2], seriesIndex: null } },
  bump: { title: '品牌排名的追赶与反超', insight: '关注名次交换而非销量大小，第一名位于顶部。', source: csv(['季度','品牌','排名'], ['Q1','Q2','Q3','Q4'].flatMap((q,i)=>['A','B','C','D','E'].map((b,j)=>[q,b,[[1,2,3,4,5],[2,1,4,3,5],[3,2,1,5,4],[4,3,1,2,5]][i][j]]))) },
  pie: { title: '收入来自哪里', insight: '四个非负部分合计100，突出订阅收入占一半以上。', source: mix },
  doughnut: { title: '收入结构与总量', insight: '环形突出构成比例，中央留白承载总量。', source: mix },
  radar: { title: '两种产品的能力侧重', insight: '所有维度均为0–100评分，轮廓展示能力取舍，不混用单位。', source: csv(['维度','产品','评分'], ['续航','性能','屏幕','便携','价格优势'].flatMap((d,i)=>['轻薄型','性能型'].map((p,j)=>[d,p,[[90,55],[60,95],[80,90],[95,45],[75,50]][i][j]]))) },
  funnel: { title: '申请流程的流失环节', insight: '人数从浏览到录取逐步减少，识别损失最大的阶段。', source: csv(['阶段','人数'], [['访问',1200],['申请',780],['初审',640],['面试',290],['录取',180]]) },
  gauge: { title: '目标完成度', insight: '单个0–100百分比指标适合快速判断距目标还有多远。', source: '指标,完成百分比\n年度进度,73' },
  waterfall: { title: '预算如何变成结余', insight: '正负增量依次累加，从起始预算追踪每笔增减；不把结余重复累加。', source: csv(['项目','变化万元'], [['期初',100],['追加',25],['设备',-32],['调研',-18],['返还',8],['服务',-12]]) },
  treemap: { title: '预算占用的大头', insight: '用矩形面积比较多个非负组成部分，先看最大支出。', source: csv(['项目','预算万元'], [['设备',42],['研发',30],['调研',14],['运维',9],['培训',5]]) },
  sunburst: { title: '业务 → 地区 → 产品的收入结构', insight: '三层同心扇区逐级展开，既看业务总份额，也看每个业务内的地区和产品贡献。', source: csv(['业务','地区','产品','收入万元'], [['订阅','华东','桌面版',32],['订阅','华东','移动版',25],['订阅','华南','桌面版',18],['订阅','华南','移动版',30],['服务','华东','培训',16],['服务','华东','实施',22],['服务','华南','培训',12],['服务','华南','实施',20]]), mapping: { hierarchyIndexes: [0,1,2], valueIndexes: [3], seriesIndex: null } },
  sankey: { title: '用户从渠道流向产品', insight: '带宽对应人数，节点合计与流入流出完全一致；重点比较搜索与推荐的产品流向。', source: csv(['渠道','产品','人数'], [['搜索','基础版',80],['搜索','专业版',35],['社交','基础版',60],['社交','专业版',15],['推荐','基础版',25],['推荐','专业版',70]]) },
  parallel: { title: '多车型的指标取舍', insight: '每条轨迹是一款车，同时观察续航、空间、性能与经济性。', source: multi, mapping: { valueIndexes: [1,2,3,4], seriesIndex: null } },
  candlestick: { title: '每个交易日的价格区间', insight: '每日同时展示开盘、收盘、最高与最低，区分上涨和下跌。', source: csv(['日期','开盘','收盘','最高','最低'], [['周一',100,108,112,97],['周二',108,103,110,99],['周三',103,115,119,102],['周四',115,111,118,107],['周五',111,121,124,110]]), mapping: { valueIndexes: [1,3,4,2], seriesIndex: null } },
  pca: { title: '四个指标中的三组实验样本', insight: '把四个不同量纲的指标标准化后投影，观察分组是否分离，并结合两轴解释率判断信息保留程度。', source: csv(['样本','组别','长度','重量','浓度','响应'], ['对照组','方案A','方案B'].flatMap((group,g)=>Array.from({length:8},(_,i)=>[`S${g+1}-${i+1}`,group,+(20+g*7+Math.sin(i*1.8)*3).toFixed(2),+(100+g*26+Math.cos(i)*12).toFixed(2),+(4+(g===1?5:0)+Math.sin(i*2.1)).toFixed(2),+(50+g*10+Math.cos(i*1.4)*9).toFixed(2)]))), mapping: { xIndex:0, valueIndexes:[2,3,4,5], seriesIndex:1 } },
  roc: { title: '预测分数如何区分两类', insight: '从高到低移动阈值，观察真阳性率与假阳性率的权衡。', source: csv(['样本','真实类别','预测分数'], [['S1','阴性',.15],['S2','阳性',.92],['S3','阴性',.28],['S4','阳性',.84],['S5','阳性',.71],['S6','阴性',.62],['S7','阳性',.55],['S8','阴性',.35],['S9','阳性',.48],['S10','阴性',.08]]) },
  volcano: { title: '效应大小与统计证据', insight: '同时看效应方向、效应幅度与p值，小p值本身不等于大效应。', source: csv(['log2变化','p值'], Array.from({length:35},(_,i)=>{const x=(i-17)/5;return [x,+(Math.pow(10,-(.2+Math.abs(x)*1.1+Math.sin(i)*.6))).toFixed(6)]})), mapping: { xIndex: 0, valueIndexes: [1], seriesIndex: null } },
  venn: { title: '两类用户的共同成员', insight: '集合A和B各有独有成员，也有三位交集成员；数量按ID去重。', source: csv(['成员','集合','计数'], [['甲','A',1],['乙','A',1],['丙','A',1],['丁','A',1],['戊','A',1],['丙','B',1],['丁','B',1],['戊','B',1],['己','B',1]]) },
  wordcloud: { title: '访谈中的高频主题', insight: '字号表达词频，快速发现反复出现的主题；不是情感或因果分析。', source: csv(['主题','词频'], [['易用',62],['速度',48],['稳定',40],['隐私',34],['导出',29],['协作',24],['学习成本',20],['配色',17],['移动端',14],['文档',12]]) },
  pareto: { title: '少数原因贡献多数故障', insight: '柱按贡献降序，累计比例寻找最值得优先处理的少数原因。', source: rank },
  polar: { title: '各方向的风频', insight: '方向天然循环，极坐标比线性类别排列更容易看出主导风向。', source: csv(['方向','频次'], [['北',12],['东北',18],['东',36],['东南',52],['南',28],['西南',15],['西',8],['西北',10]]) },
}
