import { isError } from 'h3'
import { bumpReportingDataVersion, isDataMutationResponse } from '../utils/reporting-data-version'

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('beforeResponse', (event, response) => {
    if (isError(response?.body)) return
    if (isDataMutationResponse(event.method, event.path, event.node.res.statusCode)) {
      bumpReportingDataVersion()
    }
  })
})
