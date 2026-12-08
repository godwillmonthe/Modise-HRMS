import { z } from 'zod';
export const employeeInput = z.object({employeeNo:z.string().trim().min(1).max(40), fullName:z.string().trim().min(1).max(150), position:z.string().trim().min(1).max(100), site:z.string().trim().max(100)}).strict();
export type EmployeeInput=z.infer<typeof employeeInput>;
export type Employee=EmployeeInput & {id:number};
export interface Bridge extends FoundationBridge {listEmployees():Promise<Employee[]>; addEmployee(input:EmployeeInput):Promise<Employee>; branding():Promise<string>;}
import type {FoundationBridge} from './foundation';
