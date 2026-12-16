import photo01 from '../../assets/design/photo-01.svg'
import photo02 from '../../assets/design/photo-02.svg'
import photo03 from '../../assets/design/photo-03.svg'
import photo04 from '../../assets/design/photo-04.svg'

export interface DemoPhoto {
  src: string
  alt: string
  title: string
  caption: string
  orientation: 'landscape' | 'portrait' | 'square'
}

/** Synthetic technical figures retained for the Project Log comparison. */
export const demoPhotos: DemoPhoto[] = [
  {
    src: photo01.src,
    alt: '由蓝色与灰色几何块构成的抽象技术示意图',
    title: '结构边界',
    caption: '合成画面 / 01 · 用于检查技术图示与图注排版',
    orientation: 'landscape',
  },
  {
    src: photo02.src,
    alt: '由蓝色线路与深色方块组成的硬件示意',
    title: '信号路径',
    caption: '原型记录 / 02 · 用于检查图片说明与文字',
    orientation: 'square',
  },
  {
    src: photo03.src,
    alt: '由浅色与白色几何块构成的山形轮廓示意',
    title: '远山之间',
    caption: '构图照片 / 03 · 用于检查竖向图片与移动端比例',
    orientation: 'portrait',
  },
  {
    src: photo04.src,
    alt: '由灰色与白色几何块构成的城市剪影示意',
    title: '街角光线',
    caption: '城市切片 / 04 · 用于检查成组图片的视觉节奏',
    orientation: 'landscape',
  },
]

/**
 * Tiny local SVG placeholders. They intentionally replace the earlier
 * third-party illustrations and personal travel photos so the MIT repository
 * and production build contain only synthetic demo assets.
 */
export const illustrationPhotos: DemoPhoto[] = Array.from({ length: 9 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0')
  return {
    src: `/demo/illustration-${number}.svg`,
    alt: `合成的几何渐变插画占位图 ${number}`,
    title: `插画示例 ${number}`,
    caption: `合成占位图 / ${number} · 用于验证图集版式与混合比例`,
    orientation: index % 2 === 0 ? 'landscape' : 'portrait',
  }
})

export const travelPhotos: DemoPhoto[] = Array.from({ length: 12 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0')
  return {
    src: `/demo/travel-${number}.svg`,
    alt: `合成的几何渐变风景占位图 ${number}`,
    title: `风景示例 ${number}`,
    caption: `合成占位图 / ${number} · 用于验证多图集独立浏览状态`,
    orientation: index % 3 === 0 ? 'landscape' : 'portrait',
  }
})
