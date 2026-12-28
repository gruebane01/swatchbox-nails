declare global {
  namespace App {
    interface Locals {
      user: {
        id: number;
        username: string;
        role: 'admin' | 'member';
        active: boolean;
      } | null;
      sessionId: string | null;
      adminMode: boolean;
    }
  }
}

export {};
