import { useQuery } from "@tanstack/react-query";
import type { PublicMenu, PublicStore } from "@shared/types";
import { api } from "./api";

export const useStore = () =>
  useQuery({ queryKey: ["store"], queryFn: () => api<PublicStore>("/public/store"), refetchInterval: 60_000 });

export const useMenu = () => useQuery({ queryKey: ["menu"], queryFn: () => api<PublicMenu>("/public/menu") });
