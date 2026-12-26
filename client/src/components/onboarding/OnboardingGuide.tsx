import { useEffect, useState } from 'react'
import { useTripStore } from '../../store'
import { markMapGuideSeen } from '../../lib/onboarding'
import { Btn } from '../ui'

const STEPS = [
  {
    title: '先把想去的地方放进来',
    body: '用左上「AI 推荐」或右上「景点池」添加；也可以搜索地点、右键地图，或点顶部「点选添加」。',
  },
  {
    title: '把景点排进每一天',
    body: '把右上景点拖到底部某天的卡片，或点景点旁的「加入」再选天。双击景点可改完整信息。',
  },
  {
    title: '在地图上看路线',
    body: '单击底部日卡只看这一天；点击线段可切换交通方式，拖动地图标记可直接改坐标。',
  },
]

/** One-time, non-modal checklist for the map workspace. */
export function OnboardingGuide() {
  const open = useTripStore((s) => s.guideOpen)
  const setGuideOpen = useTripStore((s) => s.setGuideOpen)
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (open) setStep(0)
  }, [open])

  if (!open) return null

  const closeGuide = () => {
    markMapGuideSeen()
    setGuideOpen(false)
  }

  const current = STEPS[step] ?? STEPS[0]
  const last = step >= STEPS.length - 1

  return (
    <section
      className="absolute left-1/2 top-28 z-30 w-[min(23rem,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-sky-200 bg-white/95 p-4 shadow-xl shadow-sky-950/10 backdrop-blur"
      role="dialog"
      aria-label="新手指引"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-600">
            三步上手 · {step + 1}/{STEPS.length}
          </p>
          <h2 className="mt-1 text-[15px] font-semibold text-slate-900">
            {current.title}
          </h2>
        </div>
        <button
          type="button"
          className="-mr-1 -mt-1 rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          aria-label="关闭新手指引"
          onClick={closeGuide}
        >
          ×
        </button>
      </div>
      <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
        {current.body}
      </p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          className="text-[12px] text-slate-400 transition hover:text-slate-600"
          onClick={closeGuide}
        >
          跳过
        </button>
        <div className="flex items-center gap-1.5">
          {step > 0 && (
            <Btn
              variant="ghost"
              className="!px-2 !py-1 !text-[12px]"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              上一步
            </Btn>
          )}
          <Btn
            variant="primary"
            className="!px-3 !py-1 !text-[12px]"
            onClick={() => (last ? closeGuide() : setStep((s) => s + 1))}
          >
            {last ? '完成' : '下一步'}
          </Btn>
        </div>
      </div>
      <p className="mt-2 text-[10px] text-slate-400">
        之后可在顶栏「?」操作指南里重看；不会自动再次弹出。
      </p>
    </section>
  )
}
