import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CreateRecoveryCodeDocument,
  CreateRegistrationCodeDocument,
  RevokeUserCodeDocument,
  UpdateUserDocument,
  type UserCodesQuery,
  type UserPermission,
  UserCodesDocument,
  UsersDocument,
  type UsersQuery,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

export type Account = UsersQuery['users']['nodes'][number];
export type UserCode = UserCodesQuery['userCodes'][number];

export const usersQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.users,
    queryFn: async ({ signal }) => (await execute(UsersDocument, undefined, { signal })).users.nodes,
  });

export const userCodesQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.userCodes,
    queryFn: async ({ signal }) => (await execute(UserCodesDocument, undefined, { signal })).userCodes,
  });

export function useCreateInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (permissions: UserPermission[]) =>
      (await execute(CreateRegistrationCodeDocument, { permissions })).createRegistrationCode,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.userCodes }),
  });
}

export function useCreateRecovery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: number) => (await execute(CreateRecoveryCodeDocument, { userId })).createRecoveryCode,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.userCodes }),
  });
}

export function useRevokeCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => execute(RevokeUserCodeDocument, { id }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.userCodes }),
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: { userId: number; permissions: UserPermission[] }) => execute(UpdateUserDocument, variables),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.users }),
  });
}
