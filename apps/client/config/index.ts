import { defineConfig } from '@tarojs/cli'

export default defineConfig({
  projectName: 'paper-assistant',
  date: '2026-09-16',
  designWidth: process.env.TARO_ENV === 'h5' ? 750 : 375,
  deviceRatio: {
    375: 2,
    640: 2.34 / 2,
    750: 1,
    828: 1.81 / 2,
  },
  sourceRoot: 'src',
  outputRoot: 'dist',
  framework: 'react',
    compiler: {
      type: 'webpack5',
      prebundle: {
        enable: false,
      },
    },
  mini: {
    enableSourceMap: false,
    postcss: {
      pxtransform: {
        enable: true,
        config: {
          mediaQuery: false,
        },
      },
    },
    webpackChain(chain) {
      chain.devtool(false)
      chain.optimization.minimize(true)
    },
  },
  h5: {
    publicPath: '/',
    postcss: {
      pxtransform: {
        enable: true,
        config: {
          mediaQuery: false,
        },
      },
    },
  },
})
