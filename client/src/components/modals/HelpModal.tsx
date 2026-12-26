import { useEffect, useState } from 'react'
import { useTripStore } from '../../store'
import { useSettingsStore } from '../../store/settingsStore'
import { Btn, inputClass } from '../ui'
import { Modal } from '../layout/Modal'

interface HelpSection {
  id: string
  title: string
  items: string[]
}

const HELP_SECTIONS: HelpSection[] = [
  {
    id: 'map',
    title: '地图选点',
    items: [
      '地图顶部搜索：选中地点后自动定位并打开添加表单，名称与坐标会预填。',
      '右键地图：打开「在此添加景点 / 复制坐标」菜单；待添加位置会显示图钉。',
      '顶部「点选添加」：进入地图点击模式，点一下地图即打开添加表单；按 Esc 取消。',
      '添加表单或景点详情里点「在地图上选点」：弹窗暂时隐藏，点地图后带着坐标返回。',
      '点击标记：气泡里可直接编辑、加入某天或删除景点；拖动标记可改坐标。',
      '悬停标记可展开名称；选中景点或聚焦某天时名称会自动显示。',
      '手动添加支持景点 / 酒店 / 餐厅，价格与链接等字段会随类型切换。',
    ],
  },
  {
    id: 'pool',
    title: '景点池与日程',
    items: [
      '单击景点：在地图上高亮定位。',
      '双击景点：打开完整编辑。',
      '拖动景点：拖到底部某天卡片，或拖进当天整理面板重新排序；也可点「加入」。',
      '单击日卡：地图只看这一天，再点一次恢复全部。',
      '双击日卡：打开当天整理面板，管理景点顺序、住宿与交通。',
      '右键日卡：展开状况，添加「下雨 / 放晴 / 累了 / 时间紧」备选。',
      '「分配」：打开当天整理面板；「装箱」会按停留时长与城市自动铺到各天，之后仍可调整。',
    ],
  },
  {
    id: 'lines',
    title: '地图线路与浮层',
    items: [
      '点击路线线段：切换这一段的交通方式。',
      '拖动浮层标题可移动面板，拖边角可调整大小。',
      '「复位」把地图视野拉回全部景点或当前日卡。',
      '浮层遮挡时，可以收起面板，或拖动标题换位置。',
    ],
  },
  {
    id: 'other',
    title: '其他入口',
    items: [
      '顶栏「骑行路书」：独立规划骑行起终点、途经点、均速与出发时间，可导出 Markdown。',
      '顶栏设置齿轮：填写 LLM 与高德 Web 服务 Key，仅保存在本机浏览器。',
      '连续点击顶栏「旅程攻略」三次：加载示例行程；示例模式下可点「退出」清空示例。',
      '开始 / 编辑信息里填天数会自动生成日程；日期可以留空。',
    ],
  },
]

export function HelpModal() {
  const open = useTripStore((s) => s.helpOpen)
  const setHelpOpen = useTripStore((s) => s.setHelpOpen)
  const setGuideOpen = useTripStore((s) => s.setGuideOpen)
  const cities = useTripStore((s) => s.cities)
  const spots = useTripStore((s) => s.spots)
  const startEditOpen = useTripStore((s) => s.startEditOpen)
  const llmApiKey = useSettingsStore((s) => s.llmApiKey)
  const amapWebServiceKey = useSettingsStore((s) => s.amapWebServiceKey)
  const setSettingsOpen = useSettingsStore((s) => s.setSettingsOpen)

  const [query, setQuery] = useState('')

  useEffect(() => {
    if (open) setQuery('')
  }, [open])

  const showStartPage =
    (cities.length === 0 && spots.length === 0) || startEditOpen
  const needle = query.trim().toLowerCase()
  const sections = HELP_SECTIONS.map((section) => {
    const titleMatches = section.title.toLowerCase().includes(needle)
    return {
      ...section,
      items:
        !needle || titleMatches
          ? section.items
          : section.items.filter((item) =>
              item.toLowerCase().includes(needle),
            ),
    }
  }).filter((section) => section.items.length > 0)

  const openSettings = () => {
    setHelpOpen(false)
    setSettingsOpen(true)
  }

  return (
    <Modal
      open={open}
      onClose={() => setHelpOpen(false)}
      label="操作指南"
      panelClassName="max-w-3xl"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/95 px-4 py-3 backdrop-blur">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">操作指南</h2>
          <p className="mt-0.5 text-[12px] text-slate-500">
            隐藏手势、常见入口与排错提示。
          </p>
        </div>
        <Btn variant="secondary" onClick={() => setHelpOpen(false)}>
          × 关闭
        </Btn>
      </header>

      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${inputClass} min-w-[200px] flex-1`}
            placeholder="筛选操作，例：右键、拖拽、交通…"
            aria-label="筛选操作"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {!showStartPage && (
            <Btn
              variant="secondary"
              className="shrink-0 !text-[12px]"
              onClick={() => {
                setHelpOpen(false)
                setGuideOpen(true)
              }}
            >
              重看三步上手
            </Btn>
          )}
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">
          搜索只筛选上方操作；下方排错和 Key 状态始终显示。
        </p>

        {sections.length === 0 ? (
          <p className="mt-4 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-[12px] text-slate-500">
            没有找到相关操作，试试「右键」「拖拽」或「日程」。
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {sections.map((section) => (
              <section
                key={section.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3"
              >
                <h3 className="text-[13px] font-semibold text-slate-800">
                  {section.title}
                </h3>
                <ul className="mt-2 space-y-1.5">
                  {section.items.map((item) => (
                    <li
                      key={item}
                      className="flex gap-1.5 text-[12px] leading-relaxed text-slate-600"
                    >
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sky-400" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        <section className="mt-5 border-t border-slate-100 pt-4">
          <h3 className="text-[13px] font-semibold text-slate-800">遇到问题</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[12px] font-semibold text-slate-800">
                  AI 推荐失败 / 没有结果
                </h4>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                    llmApiKey
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {llmApiKey ? 'LLM 已配置' : 'LLM 未配置'}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                检查 LLM API Key、Base URL、模型名和网络；没有结果时缩小范围或调整兴趣后再从 AI 面板重试。
              </p>
              <Btn
                variant="secondary"
                className="mt-2 !py-1 !text-[11px]"
                onClick={openSettings}
              >
                打开 API 设置
              </Btn>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[12px] font-semibold text-slate-800">
                  高德 POI / 路线 / 图片
                </h4>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                    amapWebServiceKey
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {amapWebServiceKey ? 'Web 服务已配置' : 'Web 服务未配置'}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                这里用的是高德「Web 服务」Key，不是地图 JS Key；两者不能混用。缺失时 POI 搜索、路线和图片补全会受影响。
              </p>
              <Btn
                variant="secondary"
                className="mt-2 !py-1 !text-[11px]"
                onClick={openSettings}
              >
                打开 API 设置
              </Btn>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:col-span-2">
              <h4 className="text-[12px] font-semibold text-slate-800">
                地图空白 / 脚本加载失败
              </h4>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                本地开发检查 <code className="font-mono">client/.env</code> 中的{' '}
                <code className="font-mono">VITE_AMAP_KEY</code> 是否为高德「Web 端(JS API)」Key，并配置{' '}
                <code className="font-mono">VITE_AMAP_SECURITY_CODE</code>；改完重启开发服务。地图 JS Key
                由构建环境注入，不在右上角设置里。另请确认高德控制台已放行当前访问域名，并检查广告拦截或代理。
              </p>
            </div>
          </div>
        </section>
      </div>
    </Modal>
  )
}
