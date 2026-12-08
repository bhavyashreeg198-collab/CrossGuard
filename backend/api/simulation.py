"""
CrossGuard — Attack Simulation Lab REST API Endpoints
Provides authenticated controls for launching, monitoring, and aborting
controlled cyber attack simulations in authorized test environments.
"""

from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from backend.core.security import require_permission, UserModel
from backend.core.logging import log_audit_event
from backend.simulator.traffic_generator import simulation_manager

router = APIRouter(prefix="/api/simulation", tags=["Simulation Lab"])


class RunSimulationRequest(BaseModel):
    scenario_id: str = Field(..., description="Identifier of the scenario to execute")
    target_ip: str = Field("127.0.0.1", description="Target IP (restricted to authorized lab targets)")


@router.get("/scenarios")
def list_scenarios(
    current_user: UserModel = Depends(require_permission("SIMULATOR_EXECUTE")),
):
    """
    Returns available demonstration scenarios and safety parameters.
    PROTECTED: Requires authenticated user with SIMULATOR_EXECUTE permission.
    """
    return {
        "scenarios": simulation_manager.list_scenarios(),
        "is_running": simulation_manager.is_running,
        "current_scenario": simulation_manager.current_scenario,
    }


@router.post("/run")
def run_simulation(
    body: RunSimulationRequest,
    current_user: UserModel = Depends(require_permission("SIMULATOR_EXECUTE")),
):
    """
    Initiates safe, controlled network traffic generation for a scenario.
    PROTECTED: Requires authenticated user with SIMULATOR_EXECUTE permission.
    """
    try:
        res = simulation_manager.run_scenario(
            scenario_id=body.scenario_id,
            target_ip=body.target_ip,
        )

        log_audit_event(
            action="SIMULATION_SCENARIO_STARTED",
            username=current_user.username,
            user_id=current_user.id,
            resource_type="SIMULATION_LAB",
            resource_id=body.scenario_id,
            status="SUCCESS",
            details={"scenario": body.scenario_id, "target": body.target_ip},
        )

        return res
    except PermissionError as pe:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(pe))
    except RuntimeError as re:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(re))


@router.post("/stop")
def stop_simulation(
    current_user: UserModel = Depends(require_permission("SIMULATOR_EXECUTE")),
):
    """
    Emergency kill switch halting any actively running attack simulation.
    PROTECTED: Requires authenticated user with SIMULATOR_EXECUTE permission.
    """
    res = simulation_manager.stop_simulation()

    log_audit_event(
        action="SIMULATION_SCENARIO_ABORTED",
        username=current_user.username,
        user_id=current_user.id,
        resource_type="SIMULATION_LAB",
        status="SUCCESS",
        details={"aborted_by": current_user.username},
    )

    return res


@router.get("/status")
def simulation_status(
    current_user: UserModel = Depends(require_permission("SIMULATOR_EXECUTE")),
):
    """
    Returns real-time execution status and packet injection counters.
    PROTECTED: Requires authenticated user with SIMULATOR_EXECUTE permission.
    """
    return {
        "is_running": simulation_manager.is_running,
        "current_scenario": simulation_manager.current_scenario,
        "packets_injected": simulation_manager.packets_injected,
    }

