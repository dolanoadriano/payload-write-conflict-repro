export type Config = {
  collections: {
    'scratch-items': ScratchItem
  }
  globals: {}
}

export interface ScratchItem {
  id: string
  title: string
  updatedAt: string
  createdAt: string
}
