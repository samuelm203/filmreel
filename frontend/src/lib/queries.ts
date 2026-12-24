import { queryOptions, useQuery } from '@tanstack/react-query'
import { getSession } from '@/lib/api'

export const sessionQuery = queryOptions({ queryKey: ['session'], queryFn: getSession })

export const useIsOwner = () => useQuery(sessionQuery).data?.owner ?? false
