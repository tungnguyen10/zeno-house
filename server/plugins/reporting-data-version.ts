import { bumpReportingDataVersion, isDataMutationResponse } from '../utils/reporting-data-version'

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('beforeResponse', (event) => {
    if (isDataMutationResponse(event.method, event.path, event.node.res.statusCode)) {
      bumpReportingDataVersion()
    }
  })
})
