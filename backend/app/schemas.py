from typing import Literal
from pydantic import BaseModel as Model, Field, model_validator, ConfigDict


class BaseModel(Model):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)


Tool = Literal["calculator", "memory_lookup"]


class AgentSpec(BaseModel):
    id: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(min_length=1, max_length=80)
    role: str = Field(min_length=1, max_length=120)
    instruction: str = Field(default="Be accurate and concise.", max_length=4000)
    tools: list[Tool] = Field(default_factory=list, max_length=2)
    x: float = 0
    y: float = 0


class Edge(BaseModel):
    source: str
    target: str


class Workflow(BaseModel):
    id: str = Field(default="default", pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    name: str = Field(min_length=1, max_length=120)
    objective: str = Field(default="", max_length=12000)
    agents: list[AgentSpec] = Field(min_length=1, max_length=24)
    edges: list[Edge] = Field(default_factory=list, max_length=120)

    @model_validator(mode="after")
    def validate_graph(self):
        ids = {a.id for a in self.agents}
        if len(ids) != len(self.agents):
            raise ValueError("Duplicate agent IDs")
        pending = {i: set() for i in ids}
        for e in self.edges:
            if e.source not in ids or e.target not in ids:
                raise ValueError("Unknown edge endpoint")
            if e.source == e.target:
                raise ValueError("Self-loop is not permitted")
            if e.source in pending[e.target]:
                raise ValueError("Duplicate edge")
            pending[e.target].add(e.source)
        while pending:
            ready = {i for i, deps in pending.items() if not deps}
            if not ready:
                raise ValueError("Workflow contains a cycle")
            pending = {i: deps - ready for i, deps in pending.items() if i not in ready}
        return self


class RunRequest(BaseModel):
    workflow: Workflow
    task: str = Field(min_length=3, max_length=12000)
    mode: Literal["demo", "nim", "openai", "ollama"] = "demo"
    revise: bool = False
    web: bool = False
    use_memory: bool = False


class MemoryItem(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=6000)
