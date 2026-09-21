const automator = require('miniprogram-automator')

async function textOf(el) {
  try { return String(await el.text()).replace(/\s+/g, ' ').trim() } catch { return '' }
}

async function brief(el) {
  if (!el) return null
  let row = {}
  try { row.text = await textOf(el) } catch {}
  try { row.size = await el.size() } catch {}
  try { row.offset = await el.offset() } catch {}
  try { row.cls = await el.attribute('class') } catch {}
  return row
}

async function list(page, selector) {
  let nodes = await page.$$(selector)
  let rows = []
  for (let el of nodes) rows.push(await brief(el))
  return rows
}

async function findByText(page, selector, needle) {
  let nodes = await page.$$(selector)
  for (let el of nodes) {
    if ((await textOf(el)).includes(needle)) return el
  }
  return null
}

async function main() {
  let port = process.env.WEAPP_AUTO_PORT || '9425'
  let mini = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:' + port })
  let page = await mini.currentPage()
  console.log('start path', page.path)

  let demo = await page.$('.chart-demo-load')
  if (demo) {
    console.log('demo', await textOf(demo))
    await demo.tap()
    await page.waitFor(800)
  }
  let run = await page.$('.run-button')
  if (run) {
    console.log('run', await textOf(run))
    await run.tap()
    await page.waitFor(1500)
  }

  page = await mini.currentPage()
  let open = await page.$('.stage-open')
  console.log('open', await brief(open))
  if (!open) {
    console.log('FAIL missing 放大查看')
    await mini.disconnect()
    process.exit(1)
  }
  await open.tap()
  await page.waitFor(1800)

  page = await mini.currentPage()
  console.log('after open path', page.path)
  console.log('expand bar', await brief(await page.$('.chart-expand-bar')))
  console.log('expand btns', JSON.stringify(await list(page, '.chart-expand-btn')))
  console.log('stage', await brief(await page.$('.chart-stage')))

  if (page.path !== 'pages/chart-expand/index') {
    console.log('FAIL did not navigate to chart-expand')
    await mini.disconnect()
    process.exit(1)
  }

  let target = await findByText(page, '.chart-expand-btn', '150')
  if (!target) {
    console.log('FAIL missing 150%')
    await mini.disconnect()
    process.exit(1)
  }
  console.log('tap 150', await brief(target))
  await target.tap()
  await page.waitFor(800)
  let afterZoom = await list(page, '.chart-expand-btn')
  console.log('after 150', JSON.stringify(afterZoom))
  let active150 = afterZoom.some(row => row && row.cls && row.cls.includes('active') && String(row.text).includes('150'))
  console.log('active150', active150)

  let close = await findByText(page, '.chart-expand-btn', '退出放大')
  console.log('tap close', await brief(close))
  if (!close) {
    console.log('FAIL missing 退出放大')
    await mini.disconnect()
    process.exit(1)
  }
  await close.tap()
  await page.waitFor(1500)
  page = await mini.currentPage()
  console.log('after close path', page.path)
  console.log('after close open', await brief(await page.$('.stage-open')))

  await mini.disconnect()
  if (!active150) {
    console.log('FAIL 150% did not become active')
    process.exit(1)
  }
  console.log('PASS enlarge toolbar taps work')
}

main().catch(error => { console.error(error); process.exit(1) })
